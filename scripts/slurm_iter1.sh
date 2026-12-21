#!/bin/bash
#SBATCH --job-name=dreamwarp-iter1
#SBATCH --partition=gpu
#SBATCH --cpus-per-task=6
#SBATCH --mem=36G
#SBATCH --gres=gpu:1
#SBATCH --time=00:45:00
#SBATCH --output=logs/slurm-iter1-%j.out
#SBATCH --error=logs/slurm-iter1-%j.err

set -euo pipefail
export HF_HUB_OFFLINE=1
export TRANSFORMERS_OFFLINE=1
export OMP_NUM_THREADS=4

cd "$HOME/DreamWarp"
mkdir -p logs
python3 scripts/verify_iter1_ops.py
python3 scripts/run_iter1_bench.py
