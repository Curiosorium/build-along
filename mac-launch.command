#!/bin/bash
cd "$(dirname "$0")" || exit 1
case "$(uname -m)" in
  arm64) ARCH=arm64 ;;
  x86_64) ARCH=x64 ;;
  *) echo "不支持的Mac架构"; exit 1 ;;
esac
NODE="$PWD/runtime/darwin-$ARCH/node"
if [ ! -f "$NODE" ]; then
  echo "运行文件缺失，请完整解压Mac版压缩包。"
  read -r -p "按回车关闭..."
  exit 1
fi
chmod u+x "$NODE"
"$NODE" mac-runtime.mjs || { read -r -p "按回车关闭..."; exit 1; }
"$NODE" secret-start.mjs
read -r -p "按回车关闭..."
