#!/usr/bin/env bash
# Atualiza o site no servidor com a última versão do GitHub e reinicia o serviço.
# Uso (no servidor): sudo -u braco /opt/braco-robotico/deploy/atualizar.sh && sudo systemctl restart braco-robotico
set -euo pipefail
cd /opt/braco-robotico
git pull --ff-only
npm ci --omit=dev
echo "Código atualizado. Agora rode: sudo systemctl restart braco-robotico"
