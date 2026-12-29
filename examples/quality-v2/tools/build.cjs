const fs=require('node:fs');fs.mkdirSync('qa-output');for(const f of ['index.html','style.css'])fs.copyFileSync(f,'qa-output/'+f);
