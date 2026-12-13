import Button from '@/components/button';
import { StageEventsError } from '@/utils/boss-room-state';

import styles from './style.module.scss';

type StageLoadErrorProps = {
  error: StageEventsError;
  onRetry: () => void;
};

export default function StageLoadError({
  error,
  onRetry,
}: StageLoadErrorProps) {
  const isRateLimited = error === 'rate-limited';

  return (
    <div className={styles.container} role="alert">
      <i
        className={`fas ${
          isRateLimited ? 'fa-hourglass-half' : 'fa-triangle-exclamation'
        } ${styles.icon} ${isRateLimited ? styles.rateLimited : styles.error}`}
        aria-hidden="true"
      />
      <p className={styles.message}>
        {isRateLimited ? 'Too many requests' : 'Failed to load replay data'}
      </p>
      <p className={styles.details}>
        {isRateLimited ? (
          <>
            You&apos;ve hit the request limit for replay data. Wait a moment and
            try again.
          </>
        ) : (
          <>
            Something went wrong while loading this stage&apos;s events. Please
            try again.
          </>
        )}
      </p>
      <div className={styles.actions}>
        <Button onClick={onRetry}>
          <i className="fas fa-rotate-right" aria-hidden="true" />
          Try again
        </Button>
      </div>
    </div>
  );
}
