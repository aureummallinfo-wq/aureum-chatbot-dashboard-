import Link from "next/link";
import { Icon, type IconName } from "./dashboard-primitives";

type EmptyStateProps = {
  icon: IconName;
  title: string;
  description: string;
  action?: { label: string; href: string };
  compact?: boolean;
};

export function EmptyState({ icon, title, description, action, compact }: EmptyStateProps) {
  return (
    <div className={`emptyState${compact ? " emptyStateCompact" : ""}`}>
      <div className="emptyStateIcon">
        <Icon name={icon} size={compact ? 28 : 36} />
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action && (
        <Link className="button buttonPrimary emptyStateAction" href={action.href}>
          {action.label}
        </Link>
      )}
    </div>
  );
}

