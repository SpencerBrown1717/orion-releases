# Orion installers

This repository holds the installers for Orion, the agent harness from [Orion AI](https://orionai.co), and their checksums. It holds no source code; the source is private.

Get Orion from [orionai.co](https://orionai.co). The website's download buttons link to the files published here.

## Versions

| Version | Released | Mac with Apple silicon | Mac with Intel | Windows | Linux |
|---|---|---|---|---|---|
| [0.3.1](https://github.com/SpencerBrown1717/orion-releases/releases/tag/v0.3.1) (beta) | 2026-12-02 | Beta | Beta | Soon | Soon |

Each release lists its files and a `SHA256SUMS.txt`. The Mac file names are `Orion-Mac-AppleSilicon.dmg` and `Orion-Mac-Intel.dmg`.

## Install on a Mac

1. Download Orion for Mac from [orionai.co](https://orionai.co).
2. Open the downloaded `.dmg` and drag **Orion** into **Applications**.
3. Open Orion from Applications.

### First open of the beta

The beta is not yet signed with an Apple Developer ID, so macOS stops the first open. On macOS 15 (Sequoia) and macOS 26 (Tahoe):

1. Open Orion once. macOS says it could not verify Orion. Click **Done**.
2. Open **System Settings**, then **Privacy & Security**.
3. Scroll down to **Security**. Next to "Orion was blocked to protect your Mac", click **Open Anyway**.
4. Confirm with your password or Touch ID, then click **Open Anyway** again.

macOS remembers your choice, so later opens work normally.

## Check your download

Each release has a `SHA256SUMS.txt` file. In Terminal, run:

```sh
shasum -a 256 ~/Downloads/Orion-Mac-AppleSilicon.dmg
```

The result must match the line for that file in `SHA256SUMS.txt` from the same release. If it doesn't match, delete the file and download it again.

## Clean-install check

[`.github/workflows/clean-install.yml`](.github/workflows/clean-install.yml) installs one release on a fresh GitHub-hosted Mac. It checks the SHA-256, copies Orion into Applications, runs the app's built-in self-test, then opens Orion normally and saves screenshots. Run it from the Actions tab with a release tag, or with a download link such as the one on orionai.co.
