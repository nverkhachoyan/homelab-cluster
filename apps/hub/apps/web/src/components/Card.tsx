import { TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

interface CardProps {
  icon: LucideIcon;
  title: string;
  titleBadge?: ReactNode;
  action?: ReactNode;
  error?: string | null;
  wide?: boolean;
  children: ReactNode;
}

export function Card({ icon: Icon, title, titleBadge, action, error, wide, children }: CardProps) {
  return (
    <section className={`card ${wide ? "span-full" : ""}`}>
      <div className="card-header">
        <div className="card-title">
          <Icon size={17} />
          <h2>{title}</h2>
          {titleBadge}
        </div>
        {action}
      </div>
      {error && (
        <div className="card-error" role="alert">
          <TriangleAlert size={13} /> Could not update: {error}
        </div>
      )}
      {children}
    </section>
  );
}
