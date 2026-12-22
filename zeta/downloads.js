const repo = 'gammadevv/z3';
const releasesUrl = `https://github.com/${repo}/releases`;
const latestUrl = `${releasesUrl}/latest`;
const firstIOSRelease = `${releasesUrl}/tag/ios-v0.6.13`;
const firstIOSDownload = `${releasesUrl}/download/ios-v0.6.13/Zeta-iOS-Unsigned.ipa`;
const platforms = {
  windows: {
    label: 'Windows',
    options: [
      ['Installer', 'Zeta-Setup-{v}.exe', 'For everyday use'],
      ['Portable', 'Zeta-{v}-win-x64.exe', 'Run without installing'],
      ['MSI', 'Zeta-{v}-win-x64.msi', 'Windows Installer package'],
    ],
    hint: 'For 64-bit Windows. Choose the installer for regular use.',
  },
  mac: {
    label: 'macOS',
    options: [
      ['Apple silicon', 'Zeta-{v}-mac-arm64.dmg', 'M-series Macs'],
      ['Intel', 'Zeta-{v}-mac-x64.dmg', 'Intel-based Macs'],
    ],
    hint: 'Choose the download that matches your Mac’s processor.',
  },
  linux: {
    label: 'Linux',
    options: [
      ['AppImage', 'Zeta-{v}-linux-x86_64.AppImage', 'Standalone app'],
      ['Debian package', 'Zeta-{v}-linux-amd64.deb', 'Debian and Ubuntu'],
    ],
    hint: 'For 64-bit Linux. Make the AppImage executable before opening it.',
  },
  ios: {
    label: 'iPhone',
    options: [['iPhone IPA', 'Zeta-{v}-ios-unsigned.ipa', 'Unsigned · iOS 15 or later']],
    hint: 'Sign and install the IPA with a sideloading tool such as AltStore Classic. A free Apple account needs to refresh the app every seven days.',
  },
  android: {
    label: 'Android',
    options: [['Android APK', 'Zeta-{v}-android.apk', 'Install on your phone']],
    hint: 'This APK uses the fork’s signing key. If you use upstream Zeta, back up your library before switching.',
  },
};

const buttons = [...document.querySelectorAll('[data-platform]')];
const packageList = document.querySelector('#packages');
const releaseInfo = document.querySelector('#release-info');
const releaseLink = document.querySelector('#release-link');
const packageHelp = document.querySelector('#package-help');
const packagePlatform = document.querySelector('#package-platform');
const device = navigator.userAgentData?.platform || navigator.userAgent;
const isiPhone = /iPhone|iPad|iPod/i.test(navigator.userAgent)
  || (/Mac/i.test(device) && navigator.maxTouchPoints > 1);
let selected = isiPhone ? 'ios' : /android/i.test(device) ? 'android' : /windows/i.test(device) ? 'windows' : /mac/i.test(device) ? 'mac' : 'linux';
let release = null;

function packageLink(label, description, href, symbol) {
  const link = document.createElement('a');
  link.className = 'package-link';
  link.href = href;
  const info = document.createElement('span');
  info.className = 'package-info';
  const detail = document.createElement('small');
  detail.textContent = description;
  info.append(label, detail);
  const arrow = document.createElement('span');
  arrow.className = 'package-arrow';
  arrow.textContent = symbol;
  arrow.setAttribute('aria-hidden', 'true');
  link.append(info, arrow);
  return link;
}

function render() {
  const { label, options, hint } = platforms[selected];
  buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.platform === selected)));
  releaseInfo.textContent = release ? `Release ${release.tag}` : 'Latest release';
  releaseLink.href = release ? `${releasesUrl}/tag/${release.tag}` : latestUrl;
  packagePlatform.textContent = label;

  const links = release ? options.flatMap(([nameLabel, template, description]) => {
    const name = template.replace('{v}', release.tag.slice(1));
    const asset = release.assets.get(name);
    return asset ? [packageLink(nameLabel, description, asset, '↓')] : [];
  }) : [];
  if (selected === 'ios' && !links.length) {
    releaseInfo.textContent = 'Release ios-v0.6.13';
    releaseLink.href = firstIOSRelease;
    packageHelp.textContent = hint;
    packageList.replaceChildren(packageLink('iPhone IPA', 'Unsigned · iOS 15 or later', firstIOSDownload, '↓'));
    return;
  }
  if (links.length) {
    packageHelp.textContent = hint;
    packageList.replaceChildren(...links);
  } else {
    packageHelp.textContent = `See the available packages for ${label} on GitHub.`;
    packageList.replaceChildren(packageLink('Downloads on GitHub', 'Open the latest release', latestUrl, '↗'));
  }
}

buttons.forEach(button => button.addEventListener('click', () => {
  selected = button.dataset.platform;
  render();
}));
render();

fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
  signal: AbortSignal.timeout(5000),
  cache: 'no-cache',
})
  .then(response => response.ok ? response.json() : null)
  .then(data => {
    if (!data || data.draft || data.prerelease || !/^v\d+\.\d+\.\d+$/.test(data.tag_name) || !Array.isArray(data.assets)) return;
    const tag = data.tag_name;
    const assets = new Map();
    for (const asset of data.assets) {
      if (asset.state !== 'uploaded' || asset.size <= 0 || !/^Zeta-[a-z0-9_.-]+$/i.test(asset.name)) continue;
      const expected = `${releasesUrl}/download/${tag}/${asset.name}`;
      if (asset.browser_download_url === expected) assets.set(asset.name, expected);
    }
    release = { tag, assets };
    render();
  })
  .catch(() => { /* The GitHub latest-release link stays available. */ });
