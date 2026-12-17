import { Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { AppModule } from '../app.module.js';

@Module({
  imports: [AppModule, DiscoveryModule],
})
export class IntrospectionModule {}
