const fs = require('fs');
const https = require('https');

const FILES = [
    {
        name: 'drops',
        url: 'https://raw.githubusercontent.com/optc-db/optc-db.github.io/master/common/js/drops.js',
        regex: /var\s+drops\s*=\s*({[\s\S]*?});/
    },
    {
        name: 'tags',
        url: 'https://raw.githubusercontent.com/optc-db/optc-db.github.io/master/common/js/units.js',
        regex: /var\s+tags\s*=\s*({[\s\S]*?});/
    }
];

const download = (fileConfig) => {
    return new Promise((resolve) => {
        console.log(`🔗 Buscando ${fileConfig.name} direto do site...`);
        https.get(fileConfig.url, (res) => {
            let data = '';
            res.on('data', (chunk) => { data += chunk; });
            res.on('end', () => {
                const match = data.match(fileConfig.regex);
                if (match && match[1]) {
                    // Limpeza básica para converter o objeto JS em JSON legível
                    let content = match[1]
                        .replace(/\/\/.*$/gm, '') // remove comentários
                        .replace(/(\w+):/g, '"$1":') // aspas nas chaves
                        .replace(/'/g, '"') // troca aspas simples
                        .replace(/,(\s*[\]}])/g, '$1'); // remove vírgulas extras

                    fs.writeFileSync(`./data/${fileConfig.name}.json`, content);
                    console.log(`✅ ${fileConfig.name}.json salvo com sucesso!`);
                } else {
                    console.log(`❌ Não encontrei os dados brutos de ${fileConfig.name}.`);
                }
                resolve();
            });
        });
    });
};

async function start() {
    for (const file of FILES) {
        await download(file);
    }
    console.log("\n🚀 Agora o Claude pode usar 'drops.json' e 'tags.json' para mostrar os locais de farm!");
}

start();