import { Button } from "@/components/ui/button";

type TaskCompletionControlProps = {
  completed: boolean;
  completedAt: string | null;
  saving: boolean;
  onToggle: () => void;
};

export default function TaskCompletionControl({
  completed,
  completedAt,
  saving,
  onToggle,
}: TaskCompletionControlProps) {
  return (
    <>
      {completed ? (
        <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-200">
          {completedAt ? `Completed · ${completedAt}` : "Completed"}
        </span>
      ) : null}
      <Button
        size="sm"
        variant="outline"
        className="h-7 px-2 text-[11px]"
        disabled={saving}
        onClick={onToggle}
      >
        {completed ? "Reopen" : "Complete"}
      </Button>
    </>
  );
}
