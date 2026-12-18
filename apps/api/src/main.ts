import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  app.use(helmet());
  app.enableCors({
    origin: process.env.APP_DOMAIN
      ? [process.env.APP_DOMAIN, 'http://localhost:3000', 'http://localhost:3005']
      : ['http://localhost:3000', 'http://localhost:3005'],
    credentials: true,
  });

  const config = new DocumentBuilder()
    .setTitle('AutoPayRadar API')
    .setDescription(
      'Verified, anti-phishing autopay & mandate reminder platform (India-first, read-only v1)',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);

  const port = Number(process.env.API_PORT || 4000);
  await app.listen(port);
  console.log(`AutoPayRadar API listening on http://localhost:${port} (OpenAPI: /docs)`);
}

bootstrap();
