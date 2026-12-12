import { CustomDecorator, SetMetadata } from '@nestjs/common';

export const SKIP_RESPONSE_ENVELOPE = 'skipResponseEnvelope';

export function SkipResponseEnvelope(): CustomDecorator<string> {
  return SetMetadata(SKIP_RESPONSE_ENVELOPE, true);
}
