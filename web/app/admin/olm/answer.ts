import { type OlmLabel } from '@/actions/olm';

export function answerName(answer: OlmLabel['answer']): string {
  if (answer === null) {
    return "can't tell";
  }
  return answer.length === 0 ? 'none of these' : answer.join(', ');
}
