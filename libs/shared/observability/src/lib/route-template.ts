import { PATH_METADATA } from '@nestjs/common/constants';
import type { ExecutionContext } from '@nestjs/common';

export function routeTemplateOf(context: ExecutionContext): string {
  const controllerPath = readPath(context.getClass());
  const handlerPath = readPath(context.getHandler());

  const segments = [controllerPath, handlerPath]
    .flatMap((path) => path.split('/'))
    .filter((segment) => segment.length > 0);

  return `/${segments.join('/')}`;
}

function readPath(target: object): string {
  const metadata: unknown = Reflect.getMetadata(PATH_METADATA, target);
  return typeof metadata === 'string' && metadata !== '/' ? metadata : '';
}
