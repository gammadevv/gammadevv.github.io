const repo = 'gammadevv/z3';
const releasesUrl = `https://github.com/${repo}/releases`;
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
let selected = /android/i.test(device) ? 'android' : /windows/i.test(device) ? 'windows' : /mac/i.test(device) ? 'mac' : 'linux';
let version = document.querySelector('#download').dataset.releaseVersion;

function render() {
  const { label, options, hint } = platforms[selected];
  buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.platform === selected)));
  releaseInfo.textContent = `Release v${version}`;
  packagePlatform.textContent = label;
  releaseLink.href = `${releasesUrl}/tag/v${version}`;
  packageHelp.textContent = hint;
  const links = options.map(([nameLabel, template, description]) => {
    const name = template.replace('{v}', version);
    const link = document.createElement('a');
    link.className = 'package-link';
    link.href = `${releasesUrl}/download/v${version}/${name}`;
    const info = document.createElement('span');
    info.className = 'package-info';
    const detail = document.createElement('small');
    detail.textContent = description;
    info.append(nameLabel, detail);
    const arrow = document.createElement('span');
    arrow.className = 'package-arrow';
    arrow.textContent = '↓';
    arrow.setAttribute('aria-hidden', 'true');
    link.append(info, arrow);
    return link;
  });
  packageList.replaceChildren(...links);
}

buttons.forEach(button => button.addEventListener('click', () => {
  selected = button.dataset.platform;
  render();
}));
render();

fetch(`https://api.github.com/repos/${repo}/releases/latest`, { signal: AbortSignal.timeout(5000) })
  .then(response => response.ok ? response.json() : null)
  .then(data => {
    if (!data || data.draft || data.prerelease || !/^v\d+\.\d+\.\d+$/.test(data.tag_name) || !Array.isArray(data.assets)) return;
    const latestVersion = data.tag_name.slice(1);
    const assets = new Set(data.assets.filter(asset => asset.state === 'uploaded' && asset.size > 0).map(asset => asset.name));
    if (!Object.values(platforms).every(({ options }) => options.every(([, name]) => assets.has(name.replace('{v}', latestVersion))))) return;
    version = latestVersion;
    render();
  })
  .catch(() => { /* Keep the pinned fork release links when the API is unavailable. */ });
