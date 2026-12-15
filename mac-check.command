#!/bin/bash
cd "$(dirname "$0")" || exit 1
case "$(uname -m)" in arm64) ARCH=arm64 ;; x86_64) ARCH=x64 ;; *) exit 1 ;; esac
NODE="$PWD/runtime/darwin-$ARCH/node"
chmod u+x "$NODE"
"$NODE" mac-runtime.mjs --check && "$NODE" codex-doctor.mjs
read -r -p "按回车关闭..."
