import { Logger } from '@nestjs/common';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';

@WebSocketGateway({ namespace: '/availability', cors: { origin: true } })
export class AvailabilityGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(AvailabilityGateway.name);

  @WebSocketServer() server!: Server;

  handleConnection(client: Socket) {
    this.logger.log(`client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`client disconnected: ${client.id}`);
  }

  @SubscribeMessage('subscribe:vendor')
  onSubscribeVendor(client: Socket, vendorId: string): { ok: true } {
    void client.join(`vendor:${vendorId}`);
    return { ok: true };
  }
}
