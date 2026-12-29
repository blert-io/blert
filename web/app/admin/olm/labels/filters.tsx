'use client';

import { useRouter, useSearchParams } from 'next/navigation';

import Select from '@/components/select';

import styles from './style.module.scss';

export type Filter = {
  param: string;
  name: string;
  options: { value: string; name: string }[];
};

export default function Filters({ filters }: { filters: Filter[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const setFilter = (param: string, value: string) => {
    const params = new URLSearchParams(searchParams);
    params.delete('page');
    if (param === 'question') {
      params.delete('label');
      params.delete('answer');
    }
    if (value === '') {
      params.delete(param);
    } else {
      params.set(param, value);
    }
    router.push(`/admin/olm/labels?${params}`);
  };

  return (
    <div className={styles.filters}>
      {filters.map(({ param, name, options }) => (
        <label key={param}>
          <span>{name}</span>
          <Select
            fluid
            value={searchParams.get(param) ?? ''}
            onChange={({ target }) => setFilter(param, target.value)}
          >
            <option value="">All</option>
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.name}
              </option>
            ))}
          </Select>
        </label>
      ))}
    </div>
  );
}
