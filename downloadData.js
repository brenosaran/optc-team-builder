const https = require('https');
const fs = require('fs');
const path = require('path');
const vm = require('vm'); // Módulo nativo para rodar JS em um ambiente isolado

const baseUrl = 'https://2shankz.github.io/optc-db.github.io/common/data/';
const filesToDownload = ['units.js', 'details.js', 'cooldowns.js', 'aliases.js'];
const outputDir = path.join(__dirname, 'data');

// Cria a pasta 'data' se ela não existir
if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir);
}

const downloadAndConvert = (filename) => {
    const url = baseUrl + filename;
    
    https.get(url, (res) => {
        let rawData = '';

        // Recebe os dados em pedaços
        res.on('data', (chunk) => {
            rawData += chunk;
        });

        // Quando o download terminar, faz a extração via Máquina Virtual
        res.on('end', () => {
            try {
                // 1. Criamos um objeto 'window' falso (como se fosse o navegador)
                const sandbox = { window: {} };
                vm.createContext(sandbox);
                
                // 2. Rodamos o código JS bruto dentro desse sandbox
                vm.runInContext(rawData, sandbox);
                
                // 3. Descobrimos qual variável foi injetada no window (ex: window.details, window.cooldowns)
                const keys = Object.keys(sandbox.window);
                if (keys.length === 0) throw new Error("Nenhum dado encontrado no objeto window.");
                
                // Pega o objeto JavaScript real
                const dataName = keys[0];
                const jsonObj = sandbox.window[dataName];
                
                // 4. Agora sim, salvamos como JSON puro
                const jsonName = filename.replace('.js', '.json');
                const outputPath = path.join(outputDir, jsonName);
                
                fs.writeFileSync(outputPath, JSON.stringify(jsonObj, null, 2));
                console.log(`✅ ${filename} convertido com sucesso para ${jsonName}!`);
                
            } catch (e) {
                console.error(`❌ Erro ao converter ${filename}: ${e.message}`);
            }
        });
    }).on('error', (e) => {
        console.error(`❌ Erro de rede ao baixar ${filename}: ${e.message}`);
    });
};

// Inicia o processo
filesToDownload.forEach(downloadAndConvert);