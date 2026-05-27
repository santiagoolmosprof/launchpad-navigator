import { useStore } from "@/lib/store";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { format } from "date-fns";
import { toast } from "sonner";

export default function Settings() {
  const { settings, updateSettings, resetData, exportData } = useStore();

  const handleExport = () => {
    const blob = new Blob([exportData()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `launchflow-${format(new Date(), "yyyy-MM-dd")}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Data exported");
  };

  return (
    <div className="p-6 lg:p-10 max-w-2xl mx-auto space-y-6 animate-fade-in">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
        <p className="text-muted-foreground mt-1">Configure your launch project.</p>
      </div>

      <section className="rounded-2xl border border-border/60 bg-card p-6 space-y-5 shadow-soft">
        <Field label="Project name">
          <Input value={settings.projectName} onChange={(e) => updateSettings({ projectName: e.target.value })} />
        </Field>
        <Field label="Launch target date">
          <Input
            type="date"
            value={settings.launchDate ? format(new Date(settings.launchDate), "yyyy-MM-dd") : ""}
            onChange={(e) => updateSettings({ launchDate: e.target.value ? new Date(e.target.value).toISOString() : undefined })}
          />
        </Field>
        <Field label="Currency">
          <Select value={settings.currency} onValueChange={(v) => updateSettings({ currency: v })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="GBP">GBP £</SelectItem>
              <SelectItem value="USD">USD $</SelectItem>
              <SelectItem value="EUR">EUR €</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field label="Theme">
          <Select value={settings.theme} onValueChange={(v: any) => updateSettings({ theme: v })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="light">Light</SelectItem>
              <SelectItem value="dark">Dark</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      </section>

      <section className="rounded-2xl border border-border/60 bg-card p-6 space-y-3 shadow-soft">
        <h2 className="font-semibold">Data</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={handleExport}>Export data</Button>
          <Button
            variant="outline"
            className="text-destructive hover:text-destructive hover:bg-destructive-soft"
            onClick={() => {
              if (confirm("Reset all data to defaults? This will clear your progress.")) {
                resetData();
                toast.success("Demo data restored");
              }
            }}
          >
            Reset demo data
          </Button>
        </div>
      </section>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}
