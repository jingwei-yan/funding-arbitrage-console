import type { ActiveTab } from "../types";

type SidebarProps = {
  activeTab: ActiveTab;
  onNavigate: (tab: ActiveTab) => void;
};

type NavItem = {
  label: string;
  tab: ActiveTab;
  hint?: string;
};

type NavGroup = {
  title: string;
  items: NavItem[];
};

const navGroups: NavGroup[] = [
  {
    title: "市场观察",
    items: [
      { label: "机会挖掘", tab: "opportunityMining", hint: "挖掘" },
      { label: "标准教学", tab: "scanner", hint: "教学" }
    ]
  },
  {
    title: "分析工具",
    items: [
      { label: "收益计算", tab: "calculator", hint: "计算" },
      { label: "爆仓风险", tab: "liquidation", hint: "强平" }
    ]
  },
  {
    title: "模拟账户",
    items: [
      { label: "模拟盘", tab: "paper", hint: "模拟" },
      { label: "监控 / 告警", tab: "monitor", hint: "提醒" }
    ]
  },
  {
    title: "辅助学习",
    items: [
      { label: "学习说明", tab: "education" },
      { label: "AI 教练", tab: "aiCoach", hint: "Agent" }
    ]
  }
];

export function Sidebar({ activeTab, onNavigate }: SidebarProps) {
  return (
    <aside className="app-sidebar">
      <div className="sidebar-brand">
        <strong>ArbiLearn</strong>
        <span>DEMO 模式已开启</span>
      </div>
      <nav className="sidebar-nav" aria-label="主导航">
        {navGroups.map((group) => (
          <section className="sidebar-nav-group" key={group.title}>
            <span className="sidebar-group-title">{group.title}</span>
            {group.items.map((item) => (
              <button
                className={activeTab === item.tab ? "active" : ""}
                aria-current={activeTab === item.tab ? "page" : undefined}
                key={item.label}
                onClick={() => onNavigate(item.tab)}
                type="button"
              >
                <span>{item.label}</span>
                {item.hint ? <small>{item.hint}</small> : null}
              </button>
            ))}
          </section>
        ))}
      </nav>
    </aside>
  );
}
