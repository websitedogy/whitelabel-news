import { ConsoleLogger, Injectable, OnModuleDestroy } from '@nestjs/common';
import { Axiom } from '@axiomhq/js';

@Injectable()
export class AxiomLoggerService
  extends ConsoleLogger
  implements OnModuleDestroy
{
  private readonly axiom: Axiom | null;
  private readonly dataset: string | undefined;

  constructor() {
    super();
    const token = process.env.AXIOM_TOKEN;
    const orgId = process.env.AXIOM_ORG_ID || undefined;
    this.dataset = process.env.AXIOM_DATASET || undefined;

    if (token) {
      this.axiom = new Axiom({ token, orgId });
      this.axiom.onError = (err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        super.error(`Axiom ingest error: ${message}`, undefined, AxiomLoggerService.name);
      };
    } else {
      this.axiom = null;
    }
  }

  override log(message: unknown, context?: string): void {
    super.log(message, context);
    this.ingest('info', message, context);
  }

  override error(message: unknown, stack?: string, context?: string): void {
    super.error(message, stack, context);
    this.ingest('error', message, context, stack);
  }

  override warn(message: unknown, context?: string): void {
    super.warn(message, context);
    this.ingest('warn', message, context);
  }

  override debug(message: unknown, context?: string): void {
    super.debug(message, context);
    this.ingest('debug', message, context);
  }

  override verbose(message: unknown, context?: string): void {
    super.verbose(message, context);
    this.ingest('verbose', message, context);
  }

  private ingest(
    level: string,
    message: unknown,
    context?: string,
    stack?: string,
  ): void {
    if (!this.axiom || !this.dataset) {
      return;
    }

    this.axiom.ingest(this.dataset, [
      {
        _time: new Date().toISOString(),
        level,
        context,
        message: typeof message === 'string' ? message : JSON.stringify(message),
        ...(stack ? { stack } : {}),
      },
    ]);
  }

  async onModuleDestroy(): Promise<void> {
    super.log('Flushing logs and shutting down logger.', AxiomLoggerService.name);
    if (this.axiom) {
      await this.axiom.flush();
    }
  }
}
