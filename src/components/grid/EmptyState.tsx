interface Props {
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function EmptyState({ title, description, action }: Props) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center justify-center gap-3 px-6 py-24 text-center">
      <div className="border-border bg-surface flex h-12 w-12 items-center justify-center rounded-full border">
        <svg width="20" height="20" viewBox="0 0 24 24" className="text-text-faint">
          <path
            d="M3 17l4-4 3 3 4-4 7 7M3 7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7z"
            stroke="currentColor"
            strokeWidth="1.5"
            fill="none"
            strokeLinejoin="round"
          />
          <circle cx="9" cy="9" r="1.5" fill="currentColor" />
        </svg>
      </div>
      <h2 className="text-text text-base font-medium">{title}</h2>
      <p className="text-text-muted text-sm">{description}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
