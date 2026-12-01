import { useEffect, useState } from 'react';

export interface TabDefinition {
  id: string;
  label: string;
  content: React.ReactNode;
}

interface TabsProps {
  tabs: TabDefinition[];
}

export default function Tabs({ tabs }: TabsProps) {
  const [activeTab, setActiveTab] = useState<string>(tabs[0]?.id ?? '');

  useEffect(() => {
    if (!tabs.some((t) => t.id === activeTab)) {
      setActiveTab(tabs[0]?.id ?? '');
    }
  }, [tabs, activeTab]);

  const current = tabs.find((t) => t.id === activeTab) ?? tabs[0];

  return (
    <div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 12 }}>
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            style={{
              fontSize: 13, padding: '6px 14px', borderRadius: 4, cursor: 'pointer',
              border: '1px solid var(--color-border)',
              background: t.id === current?.id ? 'var(--color-accent)' : 'var(--color-bg)',
              color: t.id === current?.id ? '#fff' : 'var(--color-text)',
              transition: 'all 0.15s',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      {current?.content}
    </div>
  );
}
