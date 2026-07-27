import { Controller, Get, Param } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { routeTemplateOf } from './route-template';

@Controller('ingest')
class IngestController {
  @Get('jobs/:id')
  findOne(@Param('id') id: string): string {
    return id;
  }

  @Get()
  list(): string {
    return 'all';
  }
}

@Controller()
class RootController {
  @Get('health')
  health(): string {
    return 'ok';
  }
}

@Controller('/search/')
class SlashyController {
  @Get('/')
  search(): string {
    return 'results';
  }
}

function contextFor(
  target: object,
  handler: (...args: never[]) => unknown,
): ExecutionContext {
  return {
    getClass: () => target,
    getHandler: () => handler,
  } as unknown as ExecutionContext;
}

describe('routeTemplateOf', () => {
  it('joins controller and handler paths into a template, params intact', () => {
    const route = routeTemplateOf(
      contextFor(IngestController, IngestController.prototype.findOne),
    );

    expect(route).toBe('/ingest/jobs/:id');
  });

  it('handles a handler with no path of its own', () => {
    expect(
      routeTemplateOf(
        contextFor(IngestController, IngestController.prototype.list),
      ),
    ).toBe('/ingest');
  });

  it('handles a controller with no prefix', () => {
    expect(
      routeTemplateOf(
        contextFor(RootController, RootController.prototype.health),
      ),
    ).toBe('/health');
  });

  it('normalizes stray slashes into a single clean template', () => {
    expect(
      routeTemplateOf(
        contextFor(SlashyController, SlashyController.prototype.search),
      ),
    ).toBe('/search');
  });
});
