import styles from './style.module.scss';

export default function Loading() {
  return (
    <div className={styles.loading}>
      <div className={styles.spinner} role="img" aria-label="Loading..." />
    </div>
  );
}
