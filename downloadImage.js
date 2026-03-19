const fs = require('fs');
const path = require('path');
const https = require('https');

// Carrega os IDs do seu arquivo local
const units = JSON.parse(fs.readFileSync('./data/units.json', 'utf8'));
const outputDir = path.join(__dirname, 'public', 'thumbnails');

if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

async function download(id) {
    const idNum = parseInt(id, 10);
    if (isNaN(idNum) || idNum === 0) return;

    // Lógica corrigida para as pastas:
    // pasta1: milhar (0, 1, 2...)
    // pasta2: centena com 3 dígitos (000, 100, 200...)
    const f1 = Math.floor(idNum / 1000);
    const f2 = String(Math.floor((idNum % 1000) / 100) * 100).padStart(3, '0');
    const padded = String(idNum).padStart(4, '0');
    
    const urls = [
        `https://2shankz.github.io/optc-db.github.io/api/images/thumbnail/glo/${f1}/${f2}/${padded}.png`,
        `https://2shankz.github.io/optc-db.github.io/api/images/thumbnail/jp/${f1}/${f2}/${padded}.png`
    ];

    const dest = path.join(outputDir, `${padded}.png`);
    if (fs.existsSync(dest)) return; 

    for (let url of urls) {
        try {
            await new Promise((resolve, reject) => {
                const request = https.get(url, { timeout: 5000 }, (res) => {
                    if (res.statusCode === 200) {
                        const file = fs.createWriteStream(dest);
                        res.pipe(file);
                        file.on('finish', () => { file.close(); resolve(true); });
                    } else {
                        reject();
                    }
                });
                request.on('error', () => reject());
            });
            console.log(`✅ Baixado: ${padded}.png`);
            return; 
        } catch (e) {
            // Tenta a próxima URL (JP) se a primeira (GLO) falhar
        }
    }
    console.log(`❌ Não encontrada em GLO ou JP: ${padded}.png`);
}

async function start() {
    const ids = Object.keys(units);
    console.log(`Iniciando download de ${ids.length} imagens...`);
    
    // Processa em lotes de 10 para ser mais rápido, mas sem travar o PC
    for (let i = 0; i < ids.length; i += 10) {
        const batch = ids.slice(i, i + 10).map(id => download(id));
        await Promise.all(batch);
        // Pequena pausa para não ser bloqueado pelo GitHub
        await new Promise(r => setTimeout(r, 50));
    }
    console.log("Processo finalizado!");
}

start();