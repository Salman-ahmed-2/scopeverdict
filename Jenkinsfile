pipeline {
  agent any
  environment {
    TAG = "${env.GIT_COMMIT.take(7)}"
    NAMESPACE = "idea-validator"
    REGISTRY = "${env.DOCKER_REGISTRY ?: 'localhost:5000'}"
    K8S_REGISTRY = "${env.K8S_REGISTRY ?: (env.DOCKER_REGISTRY ?: 'localhost:5000')}"
    K8S_NODE = "${env.K8S_NODE ?: 'desktop-control-plane'}"
  }
  options {
    disableConcurrentBuilds()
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
    stage('Load Images into Test Cluster') {
      steps {
        sh '''
          for svc in gateway orchestrator tools kb scorer verdict agentops; do
            docker tag ${REGISTRY}/scopeverdict-${svc}:${TAG} ${K8S_REGISTRY}/scopeverdict-${svc}:${TAG}
            docker save ${K8S_REGISTRY}/scopeverdict-${svc}:${TAG} | docker exec -i ${K8S_NODE} ctr -n k8s.io images import -
          done
        '''
      }
    }
    stage('Deploy to Test Cluster') {
      steps {
        withCredentials([
          file(credentialsId: 'kubeconfig-test', variable: 'KUBECONFIG'),
          string(credentialsId: 'internal-service-token', variable: 'SERVICE_AUTH_TOKEN')
        ]) {
          sh '''
            kubectl apply -f k8s/namespace.yaml
            printf '%s' "${SERVICE_AUTH_TOKEN}" | kubectl create secret generic scopeverdict-internal -n ${NAMESPACE} --from-file=token=/dev/stdin --dry-run=client -o yaml | kubectl apply -f -
            kubectl apply -f k8s/configmap.yaml
            sed -e "s|registry/|${K8S_REGISTRY}/|g" -e "s|:sha-placeholder|:${TAG}|g" k8s/deployments.yaml | kubectl apply -f -
            sed -e "s|registry/|${K8S_REGISTRY}/|g" -e "s|:sha-placeholder|:${TAG}|g" k8s/cronjobs-and-eval.yaml | kubectl apply -f -
            kubectl apply -f k8s/networkpolicy.yaml
            kubectl delete deployment/tool-layer deployment/verdict-engine deployment/model-server -n ${NAMESPACE} --ignore-not-found
            kubectl delete hpa/gateway-hpa -n ${NAMESPACE} --ignore-not-found
            kubectl delete ingress/scopeverdict-ingress -n ${NAMESPACE} --ignore-not-found
            kubectl delete networkpolicy/allow-tool-layer-internet-egress networkpolicy/allow-gateway-https-egress networkpolicy/allow-module-https-egress -n ${NAMESPACE} --ignore-not-found
            for svc in gateway orchestrator tools kb scorer verdict agentops; do
              kubectl rollout status deploy/${svc} -n ${NAMESPACE} --timeout=180s
            done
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
  }
  post {
    failure {
      echo 'Pipeline failed — halting promotion and triggering rollback if deployed.'
      withCredentials([file(credentialsId: 'kubeconfig-test', variable: 'KUBECONFIG')]) {
        sh '''
          for svc in gateway orchestrator tools kb scorer verdict agentops; do
            kubectl rollout undo deploy/${svc} -n ${NAMESPACE} || true
          done
        '''
      }
    }
  }
}
