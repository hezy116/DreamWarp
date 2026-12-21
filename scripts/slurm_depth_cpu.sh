#!/bin/bash
#SBATCH --job-name=dw-depth-cpu
#SBATCH --partition=gpu
#SBATCH --cpus-per-task=4
#SBATCH --mem=10G
#SBATCH --gres=gpu:1
#SBATCH --time=00:05:00
#SBATCH --output=logs/slurm-depth-%j.out
#SBATCH --error=logs/slurm-depth-%j.err

set -euo pipefail
export HF_HUB_OFFLINE=1
export TRANSFORMERS_OFFLINE=1
export OMP_NUM_THREADS=4

cd "$HOME/DreamWarp"
mkdir -p logs
python3 scripts/backfill_depth.py
