"""
M10t QLoRA Training Script (Colab / Kaggle T4 GPU)
Model: Qwen/Qwen2.5-1.5B-Instruct | PEFT LoRA r=16, alpha=32 | TRL SFTTrainer
"""
import argparse

def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base_model", default="Qwen/Qwen2.5-1.5B-Instruct")
    parser.add_argument("--train_file", default="jobs/finetune/data/train.jsonl")
    parser.add_argument("--output_dir", default="artifacts/scorer-lora-v2")
    parser.add_argument("--epochs", type=int, default=3)
    parser.add_argument("--lr", type=float, default=2e-4)
    args = parser.parse_args()

    from datasets import load_dataset
    from peft import LoraConfig
    from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig
    from trl import SFTConfig, SFTTrainer

    bnb = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4", bnb_4bit_use_double_quant=True)
    tokenizer = AutoTokenizer.from_pretrained(args.base_model)
    model = AutoModelForCausalLM.from_pretrained(args.base_model, quantization_config=bnb, device_map="auto")
    dataset = load_dataset("json", data_files=args.train_file, split="train")

    lora = LoraConfig(r=16, lora_alpha=32, lora_dropout=0.05, target_modules=["q_proj", "v_proj"])
    trainer = SFTTrainer(
        model=model,
        train_dataset=dataset,
        peft_config=lora,
        args=SFTConfig(output_dir=args.output_dir, num_train_epochs=args.epochs, learning_rate=args.lr, per_device_train_batch_size=8),
    )
    trainer.train()
    trainer.save_model(args.output_dir)

if __name__ == "__main__":
    main()
