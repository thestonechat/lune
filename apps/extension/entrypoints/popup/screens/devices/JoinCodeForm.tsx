import { formatJoinCode, joinCodeSchema } from '@lune/core/contracts';
import { MonitorSmartphone } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';

interface JoinCodeFormProps {
  loading: boolean;
  /** The server's answer to the last code tried. */
  error: string | null;
  onSubmit: (code: string) => void;
  /** Typing again clears the last answer. */
  onEdit: () => void;
}

/** "K7QM2xd4" → "K7QM-2XD4" as it is typed; the schema does the forgiving parse on submit. */
const display = (typed: string) => {
  const raw = typed.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 8);
  return raw.length > 4 ? formatJoinCode(raw) : raw;
};

export function JoinCodeForm({ loading, error, onSubmit, onEdit }: JoinCodeFormProps) {
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = joinCodeSchema.safeParse(text);
    if (parsed.success) onSubmit(parsed.data);
    else setInvalid(true);
  };

  return (
    <form noValidate onSubmit={submit} className="flex h-full flex-col">
      <div className="grid flex-1 content-start gap-5">
        <div className="grid justify-items-center gap-3 pt-2 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-accent-soft text-accent">
            <MonitorSmartphone className="size-6" aria-hidden />
          </span>
          <div className="grid gap-1">
            <h2 className="font-display text-[28px] leading-tight">Enter the code</h2>
            <p className="mx-auto max-w-[32ch] text-[13px] text-muted">On the new device, choose “I already have Lune”. It shows an 8-character code.</p>
          </div>
        </div>
        <TextField
          label="Code"
          mono
          autoFocus
          placeholder="K7QM-2XD4"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={9}
          value={text}
          onChange={(e) => {
            setText(display(e.target.value));
            setInvalid(false);
            onEdit();
          }}
          error={invalid ? 'A code is 8 letters and digits, like K7QM-2XD4.' : error}
        />
      </div>
      <Button type="submit" size="lg" block loading={loading} disabled={!text}>
        Continue
      </Button>
    </form>
  );
}
