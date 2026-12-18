import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { DemoSeedService } from '../src/seed-demo';

async function run() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const seeder = app.get(DemoSeedService);
  seeder.seedTrickyCases();
  console.log('AutoPayRadar tricky-cases seed completed.');
  await app.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
