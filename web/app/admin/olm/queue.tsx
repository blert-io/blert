'use client';

import { stageName } from '@blert/common';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';

import {
  type OlmLabel,
  type OlmQueueLabel,
  type OlmQueueQuestion,
  type OlmQueueRaid,
  saveOlmQueueLabels,
} from '@/actions/olm';
import Button, { ButtonLink } from '@/components/button';
import Card, { CardLink } from '@/components/card';
import Checkbox from '@/components/checkbox';
import Input from '@/components/input';
import RadioInput from '@/components/radio-input';
import { useToast } from '@/components/toast';
import { useClientOnly } from '@/hooks/client-only';
import { modeName, scaleNameAndColor } from '@/utils/challenge';
import { challengeUrl, stagePath } from '@/utils/url';

import { answerName } from './answer';

import styles from './style.module.scss';

type RaidDetailsProps = Pick<
  OlmQueueRaid,
  'challengeType' | 'challengeMode' | 'scale' | 'startTime'
>;

export function RaidDetails({
  challengeType,
  challengeMode,
  scale,
  startTime,
}: RaidDetailsProps) {
  const isClient = useClientOnly();

  return (
    <div className={styles.raidDetails}>
      <strong>
        {scaleNameAndColor(scale)[0]} {modeName(challengeType, challengeMode)}
      </strong>
      {isClient && (
        <time dateTime={startTime.toISOString()}>
          {startTime.toLocaleString(undefined, {
            dateStyle: 'medium',
            timeStyle: 'short',
          })}
        </time>
      )}
    </div>
  );
}

type QuestionProps = {
  question: OlmQueueQuestion;
  label: OlmLabel | undefined;
  onLabelChange: (label: OlmLabel) => void;
};

function Question({
  question: { stage, question, orb, options },
  label,
  onLabelChange,
}: QuestionProps) {
  const id = useId();

  const choices = [
    ...options.map((option) => ({
      answer: [option],
      checked: label?.answer?.includes(option) ?? false,
    })),
    { answer: [], checked: label?.answer?.length === 0 },
    { answer: null, checked: label?.answer === null },
  ];

  return (
    <div
      className={styles.question}
      role="group"
      aria-labelledby={`${id}-name`}
    >
      <span id={`${id}-name`}>{question}</span>
      <RadioInput.Group
        name={id}
        className={styles.choices}
        compact
        onChange={(index) =>
          onLabelChange({
            stage,
            question,
            orb,
            answer: choices[Number(index)].answer,
            notSure: label?.notSure ?? false,
            why: label?.why ?? null,
          })
        }
      >
        {choices.map(({ answer, checked }, index) => (
          <RadioInput.Option
            key={index}
            id={`${id}-${index}`}
            value={index}
            label={answerName(answer)}
            checked={checked}
          />
        ))}
      </RadioInput.Group>
      <div className={styles.labelDetails}>
        <Input
          id={`${id}-reason`}
          label="Reason (optional)"
          fluid
          disabled={label === undefined}
          value={label?.why ?? ''}
          onChange={({ target }) =>
            label !== undefined &&
            onLabelChange({
              ...label,
              why: target.value === '' ? null : target.value,
            })
          }
        />
        <Checkbox
          label="Not sure"
          simple
          disabled={label === undefined}
          checked={label?.notSure ?? false}
          onChange={(notSure) =>
            label !== undefined && onLabelChange({ ...label, notSure })
          }
        />
      </div>
    </div>
  );
}

type RaidFormProps = {
  raid: OlmQueueRaid;
  savedLabels: OlmLabel[];
};

function RaidForm({ raid, savedLabels }: RaidFormProps) {
  const router = useRouter();
  const showToast = useToast();

  const [labels, setLabels] = useState(() =>
    raid.questions.map(({ stage, question, orb }): OlmLabel | undefined => {
      const savedLabel = savedLabels.find(
        (label) =>
          label.stage === stage &&
          label.question === question &&
          label.orb === orb,
      );
      if (savedLabel === undefined && question === 'corrupt') {
        return {
          stage,
          question,
          orb,
          answer: ['no'],
          notSure: false,
          why: null,
        };
      }
      return savedLabel;
    }),
  );
  const [isSaving, setIsSaving] = useState(false);

  const isEditing = savedLabels.length > 0;
  const labeled = labels.filter((label) => label !== undefined);

  const saveLabels = async () => {
    setIsSaving(true);
    try {
      await saveOlmQueueLabels(raid.id, labeled);
      showToast('Labels saved', 'success');
      if (isEditing) {
        router.push('/admin/olm');
      } else {
        router.refresh();
      }
    } catch {
      showToast('Failed to save labels', 'error');
      setIsSaving(false);
    }
  };

  return (
    <div className={styles.raid}>
      <div className={styles.raidHeader}>
        <RaidDetails {...raid} />
        <span className={styles.hash}>{raid.challengeUuid}</span>
      </div>
      <div inert={isSaving}>
        {Map.groupBy(raid.questions, ({ stage }) => stage)
          .entries()
          .map(([stage, questions]) => (
            <section key={stage}>
              <div className={styles.stageHeader}>
                <h3>{stage === null ? 'Raid' : stageName(stage)}</h3>
                {stage !== null && (
                  <ButtonLink
                    href={`${challengeUrl(raid.challengeType, raid.challengeUuid)}/${stagePath(stage)}`}
                    target="_blank"
                    simple
                  >
                    Open <i className="fas fa-arrow-up-right-from-square" />
                  </ButtonLink>
                )}
              </div>
              {questions.map((question) => {
                const index = raid.questions.indexOf(question);
                return (
                  <Question
                    key={index}
                    question={question}
                    label={labels[index]}
                    onLabelChange={(label) =>
                      setLabels((current) => current.with(index, label))
                    }
                  />
                );
              })}
            </section>
          ))
          .toArray()}
      </div>
      <div className={styles.save}>
        <Button
          disabled={labeled.length < raid.questions.length}
          loading={isSaving}
          onClick={() => void saveLabels()}
        >
          Save
        </Button>
        {isEditing && (
          <ButtonLink href="/admin/olm" simple>
            Cancel
          </ButtonLink>
        )}
        <span>
          {labeled.length} of {raid.questions.length} labeled
        </span>
      </div>
    </div>
  );
}

function LabeledRaid({ labels }: { labels: OlmQueueLabel[] }) {
  const { queueId, challengeType, challengeUuid } = labels[0];

  return (
    <li>
      <RaidDetails {...labels[0]} />
      <div className={styles.actions}>
        <ButtonLink
          href={challengeUrl(challengeType, challengeUuid)}
          target="_blank"
          simple
          fontSize="0.85rem"
        >
          Open <i className="fas fa-arrow-up-right-from-square" />
        </ButtonLink>
        <ButtonLink
          href={`/admin/olm?raid=${queueId}`}
          simple
          fontSize="0.85rem"
        >
          Edit
        </ButtonLink>
      </div>
      <dl>
        {labels.map(({ stage, question, orb, answer, notSure, why }) => (
          <div key={`${stage} ${question} ${orb}`}>
            <dt>
              {stage !== null && stageName(stage)} {question}
            </dt>
            <dd>
              {answerName(answer)}
              {notSure && ' (not sure)'}
              {why !== null && <p>{why}</p>}
            </dd>
          </div>
        ))}
      </dl>
    </li>
  );
}

type QueueProps = {
  raid: OlmQueueRaid | null;
  labels: OlmQueueLabel[];
  size: number;
};

export default function Queue({ raid, labels, size }: QueueProps) {
  const isClient = useClientOnly();

  const labelsByRaid = Map.groupBy(labels, ({ queueId }) => queueId);
  const today = new Date().toDateString();
  const labeledToday = labelsByRaid
    .values()
    .filter(([{ labeledAt }]) => labeledAt.toDateString() === today)
    .toArray().length;

  return (
    <Card
      fixed
      className={styles.queue}
      header={{
        title: 'Queue',
        styles: { flexWrap: 'wrap', gap: '4px 16px' },
        action: (
          <div className={styles.details}>
            <span>{labelsByRaid.size} labeled</span>
            {isClient && <span>{labeledToday} today</span>}
            <span>{size} left to pick from</span>
          </div>
        ),
      }}
    >
      {raid === null ? (
        <p className={styles.empty}>There are no raids to label.</p>
      ) : (
        <RaidForm
          key={raid.id}
          raid={raid}
          savedLabels={labelsByRaid.get(raid.id) ?? []}
        />
      )}
      {labelsByRaid.size > 0 && (
        <section className={styles.labeledRaids}>
          <div className={styles.labeledRaidsHeader}>
            <h2>Previously labeled raids</h2>
            <CardLink href="/admin/olm/labels" text="All labels" />
          </div>
          <ul>
            {labelsByRaid
              .entries()
              .take(5)
              .map(([queueId, raidLabels]) => (
                <LabeledRaid key={queueId} labels={raidLabels} />
              ))
              .toArray()}
          </ul>
        </section>
      )}
    </Card>
  );
}
