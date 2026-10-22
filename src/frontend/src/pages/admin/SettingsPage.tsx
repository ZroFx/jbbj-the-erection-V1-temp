import { TokenSettingsForm } from "@/components/admin/TokenSettingsForm";
import { AdminGate } from "@/components/shared/AdminGate";
import { SubPage, SubPageHeading } from "@/components/shared/SubPage";
import type { ReactNode } from "react";

function Section({
  id,
  eyebrow,
  title,
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      data-ocid={`settings.${id}.section`}
      className="glass-panel rounded-sm p-6 md:p-8"
    >
      <p className="label-cine text-[10px] text-muted-foreground">{eyebrow}</p>
      <h2
        id={id}
        className="text-cine-title mt-3 pb-1 text-3xl text-foreground md:text-4xl"
      >
        {title}
      </h2>
      <div className="hairline-divider my-6" />
      {children}
    </section>
  );
}

export default function SettingsPage() {
  return (
    <SubPage ocid="admin_settings">
      <SubPageHeading eyebrow={<span>Admin review</span>} title="Settings">
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          The candidate JBBJ ledger and settlement standard.
        </p>
      </SubPageHeading>
      <AdminGate ocid="admin_settings">
        <div className="mt-12 flex flex-col gap-8 animate-fade-up">
          <Section id="token" eyebrow="JBBJ token" title="Token settings">
            <TokenSettingsForm />
          </Section>
        </div>
      </AdminGate>
    </SubPage>
  );
}
