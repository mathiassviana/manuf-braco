# Deploy no servidor AWS (EC2 com Ubuntu)

Passo a passo para publicar o site num servidor Ubuntu 22.04 ou 24.04. O Node.js roda só na máquina (porta 3000) e o Nginx atende os visitantes nas portas 80 e 443.

```
Visitante ──▶ Nginx (80/443) ──▶ Node.js (127.0.0.1:3000) ──▶ agente Foundry
```

## 1. Liberar as portas na AWS

No *Security Group* da instância, libere:

| Porta | Origem | Para quê |
|---|---|---|
| 22 (SSH) | só o seu IP | administração |
| 80 (HTTP) | 0.0.0.0/0 | site |
| 443 (HTTPS) | 0.0.0.0/0 | site com certificado |

Não abra a porta 3000: só o Nginx fala com o Node.

## 2. Instalar Node.js, Git e Nginx

```bash
sudo apt update && sudo apt upgrade -y
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs git nginx
node -v   # deve mostrar v20 ou mais recente
```

## 3. Baixar o projeto

Crie um usuário próprio para o site (sem login) e clone o repositório:

```bash
sudo useradd --system --create-home --shell /usr/sbin/nologin braco
sudo git clone https://github.com/<usuario>/<repositorio>.git /opt/braco-robotico
sudo chown -R braco:braco /opt/braco-robotico
cd /opt/braco-robotico
sudo -u braco npm ci --omit=dev
```

Se o repositório for privado, use um *deploy key* ou um token de acesso do GitHub no `git clone`.

## 4. Criar o `.env` no servidor

O `.env` não vai para o GitHub: crie direto no servidor.

```bash
sudo -u braco cp .env.example .env
sudo -u braco nano .env
sudo chmod 600 .env
```

Preencha, no mínimo:

```ini
AI_PROVIDER=foundry
FOUNDRY_ENDPOINT=https://<recurso>.services.ai.azure.com/api/projects/<projeto>/agents/<agente>/endpoint/protocols/openai/responses
FOUNDRY_API_KEY=<chave>
PORT=3000
HOST=127.0.0.1
TRUST_PROXY=1
```

- `HOST=127.0.0.1`: o Node só aceita conexões vindas da própria máquina (do Nginx).
- `TRUST_PROXY=1`: o limite de perguntas por minuto passa a valer por visitante, e não para o site inteiro.

## 5. Ligar o site como serviço

```bash
sudo cp deploy/braco-robotico.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now braco-robotico
sudo systemctl status braco-robotico     # deve mostrar "active (running)"
curl http://127.0.0.1:3000/api/health    # deve responder {"ok":true,...}
```

O serviço reinicia sozinho se cair e volta depois de um reboot.

## 6. Configurar o Nginx

```bash
sudo cp deploy/nginx-braco-robotico.conf /etc/nginx/sites-available/braco-robotico
sudo ln -s /etc/nginx/sites-available/braco-robotico /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

Abra `http://<IP-público-da-instância>` no navegador e teste o chat.

Se tiver um domínio, troque `server_name _;` pelo domínio no arquivo do Nginx (ex.: `server_name braco.exemplo.com.br;`) e recarregue o Nginx.

## 7. HTTPS (com domínio)

O certificado gratuito do Let's Encrypt exige um domínio apontando (registro A) para o IP da instância. Use um *Elastic IP* para o IP não mudar.

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d braco.exemplo.com.br
```

O Certbot ajusta o Nginx e renova o certificado sozinho.

## Atualizar o site depois de um push no GitHub

```bash
sudo -u braco /opt/braco-robotico/deploy/atualizar.sh
sudo systemctl restart braco-robotico
```

## Ver logs e diagnosticar

```bash
sudo journalctl -u braco-robotico -f        # logs do site (erros do agente aparecem aqui)
sudo tail -f /var/log/nginx/error.log       # erros do Nginx
```

| Sintoma | Causa provável |
|---|---|
| `502 Bad Gateway` | O serviço do Node não está rodando: veja `systemctl status braco-robotico` |
| Resposta do chat aparece toda de uma vez | O bloco `location /api/chat` do Nginx não foi aplicado (`proxy_buffering off`) |
| "Muitas perguntas em pouco tempo" para todos | Falta `TRUST_PROXY=1` no `.env` |
| "Chave do agente inválida" | `FOUNDRY_API_KEY` errada ou regenerada no portal do Azure |
