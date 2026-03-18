import type {
  ServiceDomain,
  ServiceDescriptor,
  RegisteredService,
} from '../types/arcService.js';

export class ServiceRegistry {
  private services = new Map<string, RegisteredService>();

  register<T>(descriptor: ServiceDescriptor, instance: T): void {
    if (this.services.has(descriptor.name)) {
      throw new Error(`Service already registered: ${descriptor.name}`);
    }
    this.services.set(descriptor.name, { descriptor, instance });
  }

  get<T = unknown>(name: string): RegisteredService<T> {
    const entry = this.services.get(name);
    if (!entry) {
      throw new Error(`Service not found: ${name}`);
    }
    return entry as RegisteredService<T>;
  }

  tryGet<T = unknown>(name: string): RegisteredService<T> | undefined {
    return this.services.get(name) as RegisteredService<T> | undefined;
  }

  getByDomain(domain: ServiceDomain): RegisteredService[] {
    const result: RegisteredService[] = [];
    for (const entry of this.services.values()) {
      if (entry.descriptor.domain === domain) {
        result.push(entry);
      }
    }
    return result;
  }

  list(): RegisteredService[] {
    return Array.from(this.services.values());
  }

  has(name: string): boolean {
    return this.services.has(name);
  }

  stats(): { total: number; byDomain: Record<string, number> } {
    const byDomain: Record<string, number> = {};
    for (const entry of this.services.values()) {
      const d = entry.descriptor.domain;
      byDomain[d] = (byDomain[d] || 0) + 1;
    }
    return { total: this.services.size, byDomain };
  }
}
