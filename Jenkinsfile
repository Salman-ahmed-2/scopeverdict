pipeline {
  agent any
  environment {
    TAG = "${env.GIT_COMMIT.take(7)}"
    NAMESPACE = "idea-validator"
    REGISTRY = "${env.DOCKER_REGISTRY ?: 'localhost:5000'}"
  }
  triggers {
    pollSCM('H/2 * * * *')
    cron('0 2 * * *')
  }
  stages {
    stage('Checkout') {
      steps {
        checkout scm
      }
    }
    stage('Build & Tag') {
      steps {
        sh '''
          for svc in gateway orchestrator tools kb scorer verdict agentops; do
            docker build -t ${REGISTRY}/scopeverdict-${svc}:${TAG} -f services/${svc}/Dockerfile .
          done
        '''
      }
    }
    stage('Push Images') {
      steps {
        sh 'bash ./scripts/push_images.sh ${TAG}'
      }
    }
    stage('Deploy to Test Cluster') {
      steps {
        withCredentials([file(credentialsId: 'kubeconfig-test', variable: 'KUBECONFIG')]) {
          sh '''
            kubectl apply -f k8s/namespace.yaml
            kubectl apply -f k8s/configmap.yaml
            kubectl apply -f k8s/deployments.yaml
            kubectl apply -f k8s/networkpolicy.yaml
            kubectl set image deploy/gateway gateway=${REGISTRY}/scopeverdict-gateway:${TAG} -n ${NAMESPACE}
            kubectl rollout status deploy/gateway -n ${NAMESPACE} --timeout=120s
          '''
        }
      }
    }
    stage('Smoke Test') {
      steps {
        withCredentials([file(credentialsId: 'kubeconfig-test', variable: 'KUBECONFIG')]) {
          sh 'bash ./scripts/smoke_test.sh'
        }
      }
    }
    stage('Nightly Evaluation Gate') {
      when { triggeredBy 'TimerTrigger' }
      steps {
        withCredentials([file(credentialsId: 'kubeconfig-test', variable: 'KUBECONFIG')]) {
          sh '''
            kubectl delete job eval-harness -n ${NAMESPACE} --ignore-not-found
            kubectl apply -f k8s/cronjobs-and-eval.yaml
            bash ./scripts/check_eval.sh
          '''
        }
      }
    }
  }
  post {
    failure {
      echo 'Pipeline failed — halting promotion and triggering rollback if deployed.'
      withCredentials([file(credentialsId: 'kubeconfig-test', variable: 'KUBECONFIG')]) {
        sh 'kubectl rollout undo deploy/gateway -n ${NAMESPACE} || true'
      }
    }
  }
}
