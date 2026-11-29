#!/data/data/com.termux/files/usr/bin/bash
set -Eeuo pipefail
ROOT="$HOME/.local/share/vizzabot-whisper"
SRC="$ROOT/whisper.cpp"
pkg install -y git clang cmake make ffmpeg curl
mkdir -p "$ROOT"
if [[ ! -d "$SRC" ]]; then
  git clone --depth 1 --branch v1.7.6 https://github.com/ggml-org/whisper.cpp.git "$SRC"
fi
if [[ ! -f "$SRC/CMakeLists.txt" ]]; then
  echo "Diretório Whisper inválido: $SRC"; exit 1
fi
cmake -S "$SRC" -B "$SRC/build" -DCMAKE_BUILD_TYPE=Release -DGGML_OPENMP=OFF -DGGML_NATIVE=OFF -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_EXAMPLES=ON
cmake --build "$SRC/build" --target whisper-cli -j2
if [[ ! -s "$SRC/models/ggml-base.bin" ]]; then
  (cd "$SRC" && bash models/download-ggml-model.sh base)
fi
test -x "$SRC/build/bin/whisper-cli"
test -s "$SRC/models/ggml-base.bin"
echo "Whisper instalado. Use !transcrever respondendo a um áudio ou vídeo."
