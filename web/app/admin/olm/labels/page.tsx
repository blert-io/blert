import { Stage, stageName } from '@blert/common';
import { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import {
  getLabeledOlmAnswerCounts,
  getLabeledOlmAnswers,
  type LabeledOlmAnswer,
  type LabeledOlmAnswerCount,
  type LabeledOlmAnswerFilter,
} from '@/actions/olm';
import { ButtonLink } from '@/components/button';
import Card from '@/components/card';
import { challengeUrl, stagePath } from '@/utils/url';

import { answerName } from '../answer';
import Nav from '../nav';
import { RaidDetails } from '../queue';
import Filters, { type Filter } from './filters';

import olmStyles from '../style.module.scss';
import styles from './style.module.scss';

const LABELS_PER_PAGE = 50;

type FilterOption = Filter['options'][number] & {
  filter: LabeledOlmAnswerFilter;
};

const AGREEMENT_OPTIONS: FilterOption[] = [
  { value: 'yes', name: 'Yes', filter: { agrees: true } },
  { value: 'no', name: 'No', filter: { agrees: false } },
];

const SOURCE_OPTIONS: FilterOption[] = [
  { value: 'random', name: 'Queue (random)', filter: { random: true } },
  { value: 'unsure', name: 'Queue (unsure)', filter: { random: false } },
  { value: 'raid', name: 'Raid page', filter: { random: null } },
];

function questionName(stage: Stage | null, question: string): string {
  return stage === null ? question : `${stageName(stage)} ${question}`;
}

function uniqueOptions(options: FilterOption[]): FilterOption[] {
  return new Map(options.map((option) => [option.value, option]))
    .values()
    .toArray();
}

function Scores({ counts }: { counts: LabeledOlmAnswerCount[] }) {
  const scored = counts.filter(
    ({ random, agrees }) => random === true && agrees !== null,
  );
  if (scored.length === 0) {
    return (
      <p className={olmStyles.empty}>No random raids have been labeled yet.</p>
    );
  }

  const versions = new Set(
    scored.map(({ model, version }) => `${model}-${version}`),
  )
    .values()
    .toArray()
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));

  return (
    <div className={styles.table}>
      <table>
        <thead>
          <tr>
            <th scope="col">Question</th>
            {versions.map((version) => (
              <th key={version} scope="col">
                {version}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Map.groupBy(scored, ({ stage, question }) =>
            questionName(stage, question),
          )
            .entries()
            .map(([question, questionCounts]) => (
              <tr key={question}>
                <th scope="row">{question}</th>
                {versions.map((name) => {
                  let agreed = 0;
                  let total = 0;
                  for (const row of questionCounts) {
                    if (`${row.model}-${row.version}` === name) {
                      agreed += row.agrees === true ? row.count : 0;
                      total += row.count;
                    }
                  }
                  return (
                    <td key={name}>
                      {total > 0 && (
                        <>
                          {agreed} of {total}
                          <span className={styles.percentage}>
                            {((agreed / total) * 100).toFixed(1)}%
                          </span>
                        </>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))
            .toArray()}
        </tbody>
      </table>
    </div>
  );
}

function LabelRow(labeled: LabeledOlmAnswer) {
  const { stage, question, label, answer, likelihood, agrees, random } =
    labeled;
  const raidUrl = challengeUrl(labeled.challengeType, labeled.challengeUuid);

  return (
    <tr>
      <td>
        <Link
          href={stage === null ? raidUrl : `${raidUrl}/${stagePath(stage)}`}
        >
          <RaidDetails {...labeled} />
        </Link>
      </td>
      <td>{questionName(stage, question)}</td>
      <td>
        {answerName(label)}
        {labeled.notSure && ' (not sure)'}
      </td>
      <td className={agrees === false ? styles.disagrees : undefined}>
        {answer?.map((option) => (
          <div key={option}>
            {option}
            <span className={styles.percentage}>
              {((likelihood?.[option] ?? 0) * 100).toFixed(1)}%
            </span>
          </div>
        ))}
      </td>
      <td className={styles.reason}>{labeled.why}</td>
      <td>
        {labeled.model}-{labeled.version}
      </td>
      <td>
        {SOURCE_OPTIONS.find(({ filter }) => filter.random === random)?.name}
      </td>
      <td>
        {labeled.queueId !== null && (
          <ButtonLink
            href={`/admin/olm?raid=${labeled.queueId}`}
            simple
            fontSize="0.85rem"
          >
            Edit
          </ButtonLink>
        )}
      </td>
    </tr>
  );
}

type LabelsPageProps = {
  searchParams: Promise<Record<string, string>>;
};

export default async function LabelsPage({ searchParams }: LabelsPageProps) {
  const counts = await getLabeledOlmAnswerCounts();
  if (counts === null) {
    notFound();
  }

  const params = await searchParams;

  const questionOptions = uniqueOptions(
    counts.map(({ stage, question }) => ({
      value: `${stage ?? 'raid'}-${question}`,
      name: questionName(stage, question),
      filter: { stage, question },
    })),
  );
  const selectedQuestion = questionOptions.find(
    ({ value }) => value === params.question,
  )?.filter;
  const questionCounts =
    selectedQuestion === undefined
      ? counts
      : counts.filter(
          ({ stage, question }) =>
            stage === selectedQuestion.stage &&
            question === selectedQuestion.question,
        );

  const filters = [
    { param: 'question', name: 'Question', options: questionOptions },
    {
      param: 'label',
      name: 'Label',
      options: uniqueOptions(
        questionCounts.map(({ label }) => ({
          value: JSON.stringify(label),
          name: answerName(label),
          filter: { label },
        })),
      ),
    },
    {
      param: 'answer',
      name: 'Answer',
      options: uniqueOptions(
        questionCounts.map(({ answer }) => ({
          value: JSON.stringify(answer),
          name: answerName(answer),
          filter: { answer },
        })),
      ),
    },
    { param: 'agrees', name: 'Agrees', options: AGREEMENT_OPTIONS },
    {
      param: 'version',
      name: 'Version',
      options: uniqueOptions(
        counts.map(({ model, version }) => ({
          value: `${model}-${version}`,
          name: `${model}-${version}`,
          filter: { model, version },
        })),
      ),
    },
    { param: 'source', name: 'Source', options: SOURCE_OPTIONS },
  ];

  const filter: LabeledOlmAnswerFilter = {};
  for (const { param, options } of filters) {
    Object.assign(
      filter,
      options.find(({ value }) => value === params[param])?.filter,
    );
  }

  const requestedPage = Number(params.page);
  const page =
    Number.isSafeInteger(requestedPage) && requestedPage > 0
      ? requestedPage
      : 1;
  const offset = (page - 1) * LABELS_PER_PAGE;

  const labels = await getLabeledOlmAnswers(filter, LABELS_PER_PAGE, offset);
  if (labels === null) {
    notFound();
  }

  const { answers, total } = labels;
  const pageUrl = (newPage: number) =>
    `/admin/olm/labels?${new URLSearchParams({ ...params, page: newPage.toString() })}`;

  return (
    <div className={olmStyles.page}>
      <Nav />
      <Card fixed header={{ title: 'Score on random raids' }}>
        <Scores counts={counts} />
      </Card>
      <Card
        fixed
        header={{
          title: 'Labels',
          action: (
            <div className={olmStyles.details}>
              {answers.length > 0 && (
                <span>
                  {offset + 1}–{offset + answers.length} of {total}
                </span>
              )}
            </div>
          ),
        }}
      >
        <Filters filters={filters} />
        {answers.length === 0 ? (
          <p className={olmStyles.empty}>No labels found.</p>
        ) : (
          <div className={styles.table}>
            <table>
              <thead>
                <tr>
                  <th scope="col">Raid</th>
                  <th scope="col">Question</th>
                  <th scope="col">Label</th>
                  <th scope="col">Answer</th>
                  <th scope="col">Reason</th>
                  <th scope="col">Version</th>
                  <th scope="col">Source</th>
                  <th scope="col">
                    <span className="sr-only">Edit</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {answers.map((labeled) => (
                  <LabelRow key={labeled.id} {...labeled} />
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className={styles.pages}>
          {page > 1 && (
            <ButtonLink href={pageUrl(page - 1)} simple>
              Previous
            </ButtonLink>
          )}
          {offset + answers.length < total && (
            <ButtonLink href={pageUrl(page + 1)} simple>
              Next
            </ButtonLink>
          )}
        </div>
      </Card>
    </div>
  );
}

export const metadata: Metadata = {
  title: 'OLM Labels',
};
