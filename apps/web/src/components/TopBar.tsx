type TopBarProps = {
  title: string;
};

export function TopBar({ title }: TopBarProps) {
  return (
    <header className="top-bar">
      <div>
        <span className="top-bar-kicker">资金费率研究与模拟</span>
        <h1>{title}</h1>
      </div>
      <div className="top-bar-actions">
        <span className="demo-pill">DEMO</span>
        <span>仅模拟 · 不接入真实账户</span>
      </div>
    </header>
  );
}
