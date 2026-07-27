import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export interface SwaggerOptions {
  title: string;
  description: string;

  path?: string;
  version?: string;
  tags?: readonly { name: string; description: string }[];
}

export function setupSwagger(
  app: INestApplication,
  options: SwaggerOptions,
): void {
  const { title, description, path = 'docs', version = '1.0' } = options;

  const builder = new DocumentBuilder()
    .setTitle(title)
    .setDescription(description)
    .setVersion(version);

  for (const tag of options.tags ?? []) {
    builder.addTag(tag.name, tag.description);
  }

  const document = SwaggerModule.createDocument(app, builder.build());

  SwaggerModule.setup(path, app, document, {
    jsonDocumentUrl: `${path}/json`,
    swaggerOptions: {
      persistAuthorization: true,
      displayRequestDuration: true,
    },
  });
}
