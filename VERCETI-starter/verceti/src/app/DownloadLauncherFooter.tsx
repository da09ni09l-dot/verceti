export default function DownloadLauncherFooter() {
  return (
    <footer className="verceti-download-footer">
      <div className="verceti-download-footer__copy">
        <strong>RADA GOV ДЛЯ WINDOWS</strong>
        <span>Настільний застосунок для всіх розділів RADA GOV · Windows 10/11 · x64</span>
      </div>
      <a
        className="verceti-download-footer__button"
        href="/api/download/radagov"
        download="RADA-GOV-Setup-1.0.2-x64.exe"
      >
        Завантажити повний інсталятор для Windows
      </a>
    </footer>
  );
}
