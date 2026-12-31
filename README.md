# Pitch for Mac

[Use Pitch in a browser](https://rishinxp.github.io/pitch-web/) or [see all Mac releases](https://github.com/RishiNxp/pitch-mac/releases).

## Version 1.3.1 preview

| About This Mac | Download |
| --- | --- |
| Chip shows Apple M series | [Apple Silicon ZIP](https://github.com/RishiNxp/pitch-mac/releases/download/preview-1.3.1/Pitch-macOS-arm64.zip) |
| Processor shows Intel | [Intel ZIP](https://github.com/RishiNxp/pitch-mac/releases/download/preview-1.3.1/Pitch-macOS-x64.zip) |

This preview is ad hoc signed and has no Apple Developer ID signature or notarization. macOS may block it. If that happens, use the web editor. [Apple’s guide to opening downloaded apps](https://support.apple.com/en-us/102445) explains the warnings.

1. In your current Pitch editor, choose **Save file** to back up the layout. Quit Pitch.
2. Expand the ZIP, drag **Pitch.app** to Applications, and open it.
3. Choose **Open saved layout** to import a JSON file. Use **Tips** to replay the guided build. Practice runs separately from your layout.

For an optional integrity check, compare the result of `shasum -a 256 ~/Downloads/Pitch-macOS-*.zip` with [SHA256SUMS.txt](https://github.com/RishiNxp/pitch-mac/releases/download/preview-1.3.1/SHA256SUMS.txt).

## Build and verify

Use Node 24 and Xcode command line tools. Run the following from the repository root, substituting x64 for arm64 on an Intel Mac.

~~~sh
npm ci
npm test
npm run build
bash scripts/package-mac.sh arm64 preview
~~~

Keep the versions in package.json and desktop/application.json together. The Mac preview workflow can be run manually without publishing. A preview-<version> tag publishes both ZIPs and checksums as a prerelease after each native runner checks the architecture, verifies the ad hoc signature, extracts the ZIP and opens the editor. A runner does not simulate the quarantine applied by a browser download.

The separate v<version> workflow requires MAC_CERT_P12_BASE64, MAC_CERT_PASSWORD, APPLE_API_KEY_BASE64, APPLE_API_KEY_ID and APPLE_API_ISSUER. It signs, notarizes, staples and assesses both architectures. Before announcing trusted support, verify the downloaded files on clean Macs, including offline editing, save and reopen, and replacement of the previous app. Keep the PitchMac data directory and application identifier stable.
