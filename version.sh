#!/bin/sh
# Перед каждой выкладкой: ./version.sh. Меняет номер версии у всех файлов сразу, чтобы браузер не смешал старые и новые.
cd "$(dirname "$0")" && V=$(date +%y%m%d%H%M)
sed -i '' -E "s#=\"(style\.css|app\.js)(\?v=[0-9]+)?\"#=\"\1?v=$V\"#g" index.html
sed -i '' -E "s#from '\./([a-z]+)\.js(\?v=[0-9]+)?'#from './\1.js?v=$V'#" app.js engine.js sound.js voice.js ideas.js talk.js talkplay.js postedit.js
sed -i '' -E "s#import\('\./([a-z]+)\.js(\?v=[0-9]+)?'\)#import('./\1.js?v=$V')#g" app.js
sed -i '' -E "s#import\('\./vendor/([a-z-]+)\.js(\?v=[0-9]+)?'\)#import('./vendor/\1.js?v=$V')#" app.js
echo "версия $V"
