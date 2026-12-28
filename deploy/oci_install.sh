#!/usr/bin/env bash
# Ubuntu ARM64 prerequisites for an OCI Always Free VM.
set -euo pipefail
sudo apt-get update
sudo apt-get install -y openjdk-17-jdk python3-venv python3-pip curl wget git tar gzip gnupg
SPARK_VERSION=3.5.1
cd /opt
sudo wget -q "https://archive.apache.org/dist/spark/${SPARK_VERSION}/spark-${SPARK_VERSION}-bin-hadoop3.tgz"
sudo tar -xzf "spark-${SPARK_VERSION}-bin-hadoop3.tgz"
sudo ln -sfn "/opt/spark-${SPARK_VERSION}-bin-hadoop3" /opt/spark
sudo rm -f "spark-${SPARK_VERSION}-bin-hadoop3.tgz"
echo "Install sbt from its current official instructions: https://www.scala-sbt.org/download.html"
sudo mkdir -p /opt/pagerank
sudo chown -R "$USER":"$USER" /opt/pagerank
printf '\nJava and Spark prerequisites installed. Install sbt using its official guide, copy the project to /opt/pagerank, then build the JAR.\n'
java -version
/opt/spark/bin/spark-submit --version
