'use client';

import { Stage, stageName } from '@blert/common';
import {
  CSSProperties,
  ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';

import {
  deleteOlmLabel,
  getOlmLabels,
  type OlmAnswer,
  type OlmLabel,
  saveOlmLabel,
} from '@/actions/olm';
import Button from '@/components/button';
import Checkbox from '@/components/checkbox';
import Input from '@/components/input';
import { useToast } from '@/components/toast';
import { GLOBAL_TOOLTIP_ID } from '@/components/tooltip';

import BloatIcon from '@/svg/bloat.svg';
import MaidenIcon from '@/svg/maiden.svg';
import NylocasIcon from '@/svg/nyloking.svg';
import SotetsegIcon from '@/svg/sotetseg.svg';
import VerzikIcon from '@/svg/verzik.svg';
import XarpusIcon from '@/svg/xarpus.svg';

import styles from './olm-answers.module.scss';
import overviewStyles from './style.module.scss';

const STAGE_ICONS: Partial<Record<Stage, typeof MaidenIcon>> = {
  [Stage.TOB_MAIDEN]: MaidenIcon,
  [Stage.TOB_BLOAT]: BloatIcon,
  [Stage.TOB_NYLOCAS]: NylocasIcon,
  [Stage.TOB_SOTETSEG]: SotetsegIcon,
  [Stage.TOB_XARPUS]: XarpusIcon,
  [Stage.TOB_VERZIK]: VerzikIcon,
};

function formatLikelihood(likelihood: number): string {
  const percent = likelihood * 100;
  if (percent > 0 && percent < 0.0001) {
    return `${percent.toExponential(1)}%`;
  }
  return `${percent.toFixed(4)}%`;
}

type OptionProps = {
  option: string;
  likelihood: number | null;
  isAnswer: boolean;
  isLabeled: boolean;
  radioName: string;
  onPick?: () => void;
};

function Option({
  option,
  likelihood,
  isAnswer,
  isLabeled,
  radioName,
  onPick,
}: OptionProps) {
  return (
    <dd
      className={`${styles.option} ${isAnswer ? styles.answer : ''} ${isLabeled ? styles.labeled : ''}`}
      style={{ '--likelihood': `${(likelihood ?? 0) * 100}%` } as CSSProperties}
    >
      <div className={styles.bar}>
        <span className={styles.fill} />
        {onPick === undefined ? (
          <span className={styles.name}>{option}</span>
        ) : (
          <label className={styles.name}>
            <input
              type="radio"
              className="sr-only"
              name={radioName}
              checked={isLabeled}
              onChange={onPick}
            />
            {option}
          </label>
        )}
        {isLabeled && (
          <span className={styles.check}>
            <i className="fas fa-circle-check" />
            <span className="sr-only">Your label</span>
          </span>
        )}
      </div>
      <span
        className={styles.likelihood}
        data-tooltip-id={GLOBAL_TOOLTIP_ID}
        data-tooltip-content={likelihood?.toString()}
      >
        {likelihood !== null && formatLikelihood(likelihood)}
      </span>
    </dd>
  );
}

type LabelDetailsProps = {
  id: string;
  label: OlmLabel;
  onChange?: (label: OlmLabel | undefined) => void;
};

function LabelDetails({ id, label, onChange }: LabelDetailsProps) {
  if (onChange === undefined) {
    if (!label.notSure && label.why === null) {
      return null;
    }

    return (
      <dd className={styles.details}>
        <strong>Your label{label.notSure && ' (not sure)'}</strong>
        {label.why !== null && <p>{label.why}</p>}
      </dd>
    );
  }

  return (
    <dd className={styles.editing}>
      <Input
        id={`${id}-reason`}
        label="Reason (optional)"
        fluid
        value={label.why ?? ''}
        onChange={({ target }) =>
          onChange({ ...label, why: target.value === '' ? null : target.value })
        }
      />
      <div className={styles.controls}>
        <Checkbox
          label="Not sure"
          simple
          checked={label.notSure}
          onChange={(notSure) => onChange({ ...label, notSure })}
        />
        <Button
          simple
          subtle
          fontSize="0.85rem"
          onClick={() => onChange(undefined)}
        >
          Clear label
        </Button>
      </div>
    </dd>
  );
}

type QuestionProps = OlmAnswer & {
  label?: OlmLabel;
  onStartLabeling: () => void;
  onLabelChange?: (label: OlmLabel | undefined) => void;
};

function Question({
  stage,
  question,
  orb,
  answer,
  likelihood,
  reason,
  label,
  onStartLabeling,
  onLabelChange,
}: QuestionProps) {
  const id = useId();

  const isLabeling = onLabelChange !== undefined && likelihood !== null;

  const options = Object.entries(likelihood ?? {})
    .map(([option, optionLikelihood]) => ({
      option,
      likelihood: optionLikelihood,
      isAnswer: answer?.includes(option) ?? false,
      isLabeled: label?.answer?.includes(option) ?? false,
      labelAnswer: [option],
    }))
    .sort(
      (a, b) =>
        Number(b.isAnswer) - Number(a.isAnswer) || b.likelihood - a.likelihood,
    );

  const otherOptions = [
    {
      option: "can't tell",
      isLabeled: label?.answer === null,
      labelAnswer: null,
    },
    {
      option: 'none of these',
      isLabeled: label?.answer?.length === 0,
      labelAnswer: [],
    },
    ...(label?.answer ?? [])
      .filter((option) => likelihood?.[option] === undefined)
      .map((option) => ({ option, isLabeled: true, labelAnswer: [option] })),
  ]
    .filter(({ isLabeled }) => isLabeling || isLabeled)
    .map((option) => ({ ...option, likelihood: null, isAnswer: false }));

  const pick = (labelAnswer: OlmLabel['answer']) => {
    onLabelChange?.({
      stage,
      question,
      orb,
      answer: labelAnswer,
      notSure: label?.notSure ?? false,
      why: label?.why ?? null,
    });
  };

  return (
    <div className={styles.question}>
      <dt>{question}</dt>
      {label === undefined && !isLabeling && likelihood !== null && (
        <dd className={styles.unlabeled}>
          <button type="button" onClick={onStartLabeling}>
            <i className="fas fa-tag" /> Label
          </button>
        </dd>
      )}
      {reason !== null && <dd className={styles.reason}>{reason}</dd>}
      {[...otherOptions, ...options].map(({ labelAnswer, ...option }) => (
        <Option
          key={option.option}
          {...option}
          radioName={id}
          onPick={isLabeling ? () => pick(labelAnswer) : undefined}
        />
      ))}
      {label !== undefined && (
        <LabelDetails
          id={id}
          label={label}
          onChange={isLabeling ? onLabelChange : undefined}
        />
      )}
    </div>
  );
}

type StageAnswersProps = {
  stage: Stage | null;
  index: number;
  children: ReactNode;
};

function StageAnswers({ stage, index, children }: StageAnswersProps) {
  const Icon = stage === null ? undefined : STAGE_ICONS[stage];

  return (
    <section
      className={styles.stage}
      style={{ '--stage-index': index } as CSSProperties}
    >
      <div className={styles.watermark} aria-hidden>
        {Icon === undefined ? <i className="fas fa-trophy" /> : <Icon />}
      </div>
      <h3>{stage === null ? 'Raid' : stageName(stage)}</h3>
      <dl>{children}</dl>
    </section>
  );
}

type OlmAnswersProps = {
  challengeUuid: string;
  answers: OlmAnswer[];
  labels: OlmLabel[];
};

export function OlmAnswers({
  challengeUuid,
  answers,
  labels,
}: OlmAnswersProps) {
  const showToast = useToast();
  const stagesRef = useRef<HTMLDivElement>(null);
  const [isRevealed, setIsRevealed] = useState(false);

  const labelsByAnswer = (allLabels: OlmLabel[]) =>
    answers.map((answer) =>
      allLabels.find(
        (label) =>
          label.stage === answer.stage &&
          label.question === answer.question &&
          label.orb === answer.orb,
      ),
    );
  const [savedLabels, setSavedLabels] = useState(() => labelsByAnswer(labels));
  const [draftLabels, setDraftLabels] = useState<typeof savedLabels | null>(
    null,
  );
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const stages = stagesRef.current;
    if (stages === null) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsRevealed(true);
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -10% 0px' },
    );

    observer.observe(stages);
    return () => observer.disconnect();
  }, []);

  const copyAnswers = async () => {
    try {
      const json = JSON.stringify({ uuid: challengeUuid, answers }, null, 2);
      await navigator.clipboard.writeText(json);
      showToast('Answers copied to clipboard', 'success');
    } catch {
      showToast('Failed to copy answers', 'error');
    }
  };

  if (answers.length === 0) {
    return (
      <section className={overviewStyles.section}>
        <div className={overviewStyles.sectionHeader}>
          <h2>OLM Answers</h2>
        </div>
        <p className={styles.empty}>There are no answers for this raid.</p>
      </section>
    );
  }

  const { model, version, hash, createdAt } = answers[0];
  const answersByStage = Map.groupBy(answers, (answer) => answer.stage);
  const answered = answers.filter((answer) => answer.likelihood !== null);
  const labeled = answered.filter(
    (answer) =>
      (draftLabels ?? savedLabels)[answers.indexOf(answer)] !== undefined,
  );

  const startLabeling = () => setDraftLabels(savedLabels);

  const saveLabels = async (drafts: typeof savedLabels) => {
    setIsSaving(true);
    try {
      for (const [index, draft] of drafts.entries()) {
        if (draft === savedLabels[index]) {
          continue;
        }

        if (draft === undefined) {
          const { stage, question, orb } = answers[index];
          await deleteOlmLabel(challengeUuid, { stage, question, orb });
        } else {
          await saveOlmLabel(challengeUuid, { ...draft, model, version });
        }
        setSavedLabels((current) => current.with(index, draft));
      }

      setSavedLabels(labelsByAnswer((await getOlmLabels(challengeUuid)) ?? []));
      setDraftLabels(null);
      showToast('Labels saved', 'success');
    } catch {
      showToast('Failed to save labels', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className={overviewStyles.section}>
      <div className={`${overviewStyles.sectionHeader} ${styles.header}`}>
        <h2>
          <i className="fa-solid fa-user-shield" aria-hidden="true" />
          OLM Answers
        </h2>
        <div className={styles.answeredBy}>
          <span className={styles.model}>{`${model}-${version}`}</span>
          <span className={styles.hash}>{hash}</span>
          <time dateTime={createdAt.toISOString()}>
            {createdAt.toLocaleString(undefined, {
              dateStyle: 'medium',
              timeStyle: 'long',
            })}
          </time>
          <Button
            icon
            subtle
            tooltip="Copy as JSON"
            onClick={() => void copyAnswers()}
          >
            <i className="fas fa-copy" />
            <span className="sr-only">Copy as JSON</span>
          </Button>
        </div>
      </div>
      {answered.length > 0 && (
        <div className={styles.labeling}>
          <span>
            {labeled.length} of {answered.length} labeled
          </span>
          {draftLabels === null ? (
            <Button simple fontSize="0.85rem" onClick={startLabeling}>
              Label
            </Button>
          ) : (
            <>
              <Button
                fontSize="0.85rem"
                disabled={draftLabels === savedLabels}
                loading={isSaving}
                onClick={() => void saveLabels(draftLabels)}
              >
                Save
              </Button>
              <Button
                simple
                fontSize="0.85rem"
                disabled={isSaving}
                onClick={() => setDraftLabels(null)}
              >
                Cancel
              </Button>
            </>
          )}
        </div>
      )}
      <div
        ref={stagesRef}
        className={`${styles.stages} ${isRevealed ? styles.revealed : ''}`}
        inert={isSaving}
      >
        {[...answersByStage].map(([stage, stageAnswers], stageIndex) => (
          <StageAnswers key={stage} stage={stage} index={stageIndex}>
            {stageAnswers.map((answer) => {
              const index = answers.indexOf(answer);
              return (
                <Question
                  key={index}
                  {...answer}
                  label={(draftLabels ?? savedLabels)[index]}
                  onStartLabeling={startLabeling}
                  onLabelChange={
                    draftLabels === null
                      ? undefined
                      : (label) =>
                          setDraftLabels(draftLabels.with(index, label))
                  }
                />
              );
            })}
          </StageAnswers>
        ))}
      </div>
    </section>
  );
}
