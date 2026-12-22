#!/bin/bash
# 不依赖 vsce 的打包：vsix 就是带清单的 zip。能联网时也可以用 `npx @vscode/vsce package`
set -euo pipefail
cd "$(dirname "$0")"
VER=$(node -p "require('./package.json').version")
PUB=$(node -p "require('./package.json').publisher")
NAME=$(node -p "require('./package.json').name")
OUT="$NAME-$VER.vsix"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/extension"
cp package.json extension.js usage.js LICENSE README.md "$TMP/extension/"
cat > "$TMP/[Content_Types].xml" <<'EOF'
<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension=".json" ContentType="application/json"/><Default Extension=".js" ContentType="application/javascript"/><Default Extension=".md" ContentType="text/markdown"/><Default Extension=".vsixmanifest" ContentType="text/xml"/><Default Extension="" ContentType="text/plain"/></Types>
EOF
cat > "$TMP/extension.vsixmanifest" <<EOF
<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
  <Metadata>
    <Identity Language="en-US" Id="$NAME" Version="$VER" Publisher="$PUB"/>
    <DisplayName>Claude Token Usage</DisplayName>
    <Description xml:space="preserve">Show today's Claude Code token usage in the status bar</Description>
    <Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="^1.80.0"/></Properties>
  </Metadata>
  <Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation>
  <Dependencies/>
  <Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/></Assets>
</PackageManifest>
EOF
rm -f "$OUT"
(cd "$TMP" && zip -qr - '[Content_Types].xml' extension.vsixmanifest extension) > "$OUT"
echo "$OUT"
