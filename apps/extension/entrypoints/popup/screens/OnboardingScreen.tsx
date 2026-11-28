import { UNNAMED_OWNER } from '@lune/core/contracts';
import { useMutation } from '@tanstack/react-query';
import { ChevronLeft } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useState } from 'react';
import { Wordmark } from '@/components/ui/Brand';
import { IconButton } from '@/components/ui/IconButton';
import { MessageError, send, type Request } from '@/lib/messaging';
import { screen } from '@/lib/motion';
import { AllowanceStep } from './onboarding/AllowanceStep';
import { CreatingStep } from './onboarding/CreatingStep';
import { DoneStep } from './onboarding/DoneStep';
import { JoinStep } from './onboarding/join/JoinStep';
import { useJoin, useResumedJoin } from './onboarding/join/useJoin';
import { PasswordStep } from './onboarding/PasswordStep';
import { StepIndicator } from './onboarding/StepIndicator';
import { WelcomeStep } from './onboarding/WelcomeStep';
import { allowanceBaseUnits, DEFAULT_ALLOWANCE } from '@/components/allowance/allowanceAmount';

type Step = 'welcome' | 'password' | 'allowance' | 'creating' | 'done' | 'join';
type SetupRequest = Omit<Extract<Request, { type: 'wallet.setup' }>, 'type'>;

const NEW_FLOW: readonly Step[] = ['welcome', 'password', 'allowance', 'creating', 'done'];
/** A key exists (unlocked) but the wallet was never created: only the allowance (+ password) is left. */
const RESUME_FLOW: readonly Step[] = ['allowance', 'creating', 'done'];
/** "I already have Lune": a password for this browser's key, then a code that an owner device approves. */
const JOIN_FLOW: readonly Step[] = ['welcome', 'password', 'join'];
/** Reopened while a join was in progress. */
const JOIN_RESUME_FLOW: readonly Step[] = ['join'];
const INPUT_STEPS: ReadonlySet<Step> = new Set(['welcome', 'password', 'allowance']);

interface OnboardingScreenProps {
  resume?: boolean;
  /** Fired as wallet.setup or a join starts, so the app keeps onboarding on screen when the vault flips to unlocked. */
  onStart: () => void;
  /** Done step's CTA: the app takes over (router reset + refetch). */
  onFinished: () => void;
}

/** "Not my wallet" deleted the key mid-join: start over from a clean welcome step (never as a resume). */
export function OnboardingScreen({ resume = false, ...props }: OnboardingScreenProps) {
  const [attempt, setAttempt] = useState(0);
  return <OnboardingFlow key={attempt} {...props} resume={attempt === 0 && resume} onRestart={() => setAttempt((n) => n + 1)} />;
}

function OnboardingFlow({ resume = false, onStart, onFinished, onRestart }: OnboardingScreenProps & { onRestart: () => void }) {
  // Captured once: the app may stop passing `resume` once setup succeeds, mid-flow.
  const [resuming] = useState(resume);
  const [chosen, setChosen] = useState(() => (resuming ? RESUME_FLOW : NEW_FLOW));
  const resumed = useResumedJoin(resuming, onStart);
  const flow = resumed.reply ? JOIN_RESUME_FLOW : chosen;
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [allowance, setAllowance] = useState(DEFAULT_ALLOWANCE);
  const setup = useMutation({ mutationFn: (request: SetupRequest) => send({ type: 'wallet.setup', ...request }) });
  const join = useJoin(resumed.reply);

  const step = flow[index]!;
  const inputSteps = flow.filter((s) => INPUT_STEPS.has(s));
  const displayName = name.trim() || UNNAMED_OWNER;

  const next = useCallback(() => {
    setDirection(1);
    setIndex((i) => i + 1);
  }, []);
  const choose = (target: readonly Step[]) => {
    setChosen(target);
    next();
  };
  const goTo = (target: Step) => {
    const to = flow.indexOf(target);
    setDirection(to > index ? 1 : -1);
    setIndex(to);
  };

  const start = (stepPassword: string | null) => {
    const allowancePerDay = allowanceBaseUnits(allowance);
    if (!allowancePerDay) return;
    onStart();
    setup.mutate({ password: stepPassword ?? password, displayName, allowancePerDay });
    next();
  };

  const retry = () => {
    if (setup.variables) setup.mutate(setup.variables);
  };

  // A wrong password in the new flow means it changed after a partial setup — fix it where it was typed.
  const backFromError = () => goTo(flow === NEW_FLOW && setup.error instanceof MessageError && setup.error.code === 'wrong_password' ? 'password' : 'allowance');

  const view = (() => {
    switch (step) {
      case 'welcome':
        return <WelcomeStep name={name} onNameChange={setName} onNext={() => choose(NEW_FLOW)} onJoin={() => choose(JOIN_FLOW)} />;
      case 'password':
        return (
          <PasswordStep
            initial={password}
            onNext={(value) => {
              setPassword(value);
              if (flow === JOIN_FLOW) {
                onStart();
                join.start(value);
              }
              next();
            }}
          />
        );
      case 'allowance':
        return <AllowanceStep value={allowance} onChange={setAllowance} askPassword={flow === RESUME_FLOW} onSubmit={start} />;
      case 'creating':
        return <CreatingStep status={setup.isError ? 'error' : setup.isSuccess ? 'success' : 'pending'} error={setup.error} onRetry={retry} onBack={backFromError} onComplete={next} />;
      case 'done':
        return <DoneStep onOpen={onFinished} />;
      case 'join':
        return <JoinStep join={join} onBack={flow === JOIN_FLOW ? () => goTo('password') : undefined} onFinished={onFinished} onRestart={onRestart} />;
    }
  })();

  const inputIndex = inputSteps.indexOf(step);
  const canGoBack = inputIndex > 0;

  return (
    <div className="flex h-full flex-col bg-bg">
      <header className="flex h-14 shrink-0 items-center gap-2 px-3">
        <div className="size-9 shrink-0">
          {canGoBack && (
            <IconButton label="Back" onClick={() => goTo(inputSteps[inputIndex - 1]!)}>
              <ChevronLeft />
            </IconButton>
          )}
        </div>
        <div className="flex flex-1 justify-center">{inputIndex >= 0 && inputSteps.length > 1 ? <StepIndicator current={inputIndex} total={inputSteps.length} /> : <Wordmark className="text-xl!" />}</div>
        <div className="size-9 shrink-0" aria-hidden />
      </header>

      <div className="relative flex-1 overflow-hidden">
        {/* Nothing until a reopened popup knows whether a join was in progress. */}
        {!resumed.checking && (
          <AnimatePresence mode="popLayout" initial={false} custom={direction}>
            <motion.div key={step} custom={direction} variants={screen} initial="enter" animate="center" exit="exit" className="absolute inset-0">
              {view}
            </motion.div>
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}
