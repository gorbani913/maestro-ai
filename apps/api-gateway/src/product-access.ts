import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { evaluateProductAccess, ProductId, ProductPermission, TrustedAccessContext } from '@maestro/contracts';

// No runtime fixtures, environment switch, header-based identity, or service-token-as-user bypass.
// A future authentication adapter must verify identity/membership and resolve authoritative entitlements.
@Injectable()
export class TrustedIdentityResolver {
  async resolve(_request: Request): Promise<TrustedAccessContext | undefined> {
    return undefined;
  }
}
type ProductRequirement = { product: ProductId; permission: ProductPermission };
const PRODUCT_ACCESS = 'maestro.product-access';
export const RequireProductAccess = (product: ProductId, permission: ProductPermission) =>
  SetMetadata(PRODUCT_ACCESS, { product, permission } satisfies ProductRequirement);

@Injectable()
export class ProductAccessGuard implements CanActivate {
  constructor(private readonly resolver: TrustedIdentityResolver, private readonly reflector: Reflector) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requirement = this.reflector.get<ProductRequirement>(PRODUCT_ACCESS, context.getHandler());
    if (!requirement) throw new ForbiddenException();
    const identity = await this.resolver.resolve(context.switchToHttp().getRequest<Request>());
    const decision = evaluateProductAccess(identity, {
      tenantId: identity?.tenantId ?? '', ...requirement,
    });
    if (!decision.allowed) {
      if (decision.reason === 'unauthenticated') throw new UnauthorizedException();
      throw new ForbiddenException();
    }
    return true;
  }
}
