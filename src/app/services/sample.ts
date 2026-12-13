import { ClassNode, Diagram, Member, Relation, RelationType, emptyDiagram, uid } from '../models/diagram.model';
import { parseMember } from '../utils/uml';

function members(lines: string[]): Member[] {
  return lines.map((l) => {
    const p = parseMember(l)!;
    const { isMethod: _ignored, ...m } = p;
    return m;
  });
}

function node(
  name: string,
  kind: ClassNode['kind'],
  x: number,
  y: number,
  attrs: string[] = [],
  methods: string[] = [],
  values: string[] = [],
): ClassNode {
  return { id: uid('n_'), name, kind, x, y, attributes: members(attrs), methods: members(methods), values };
}

function rel(type: RelationType, s: ClassNode, t: ClassNode, sourceMult = '', targetMult = '', label = ''): Relation {
  return { id: uid('r_'), type, sourceId: s.id, targetId: t.id, sourceMult, targetMult, label };
}

/** A small Parking Lot example so first-time users see how things work. */
export function sampleDiagram(): Diagram {
  const d = emptyDiagram('Parking Lot (example)');
  d.example = true;
  const lot = node('ParkingLot', 'class', 80, 60, ['- static instance: ParkingLot', '- name: String'], [
    '+ static getInstance(): ParkingLot',
    '+ park(vehicle: Vehicle): Ticket',
    '+ unpark(ticket: Ticket): double',
  ]);
  const floor = node('ParkingFloor', 'class', 80, 330, ['- floorNo: int'], ['+ findSpot(type: VehicleType): ParkingSpot']);
  const spot = node('ParkingSpot', 'abstract', 440, 330, ['# id: String', '# occupied: boolean'], [
    '+ abstract canFit(v: Vehicle): boolean',
    '+ assign(v: Vehicle): void',
  ]);
  const vehicle = node('Vehicle', 'abstract', 820, 330, ['# plate: String', '# type: VehicleType']);
  const vtype = node('VehicleType', 'enum', 820, 560, [], [], ['CAR', 'BIKE', 'TRUCK']);
  const ticket = node('Ticket', 'class', 440, 60, ['- id: String', '- entryTime: long'], ['+ getDuration(): long']);
  const payment = node('PaymentStrategy', 'interface', 820, 60, [], ['+ pay(amount: double): boolean']);
  const card = node('CardPayment', 'class', 820, 190, [], ['+ pay(amount: double): boolean']);

  d.nodes = [lot, floor, spot, vehicle, vtype, ticket, payment, card];
  d.relations = [
    rel('composition', lot, floor, '1', '1..*'),
    rel('aggregation', floor, spot, '1', '*'),
    rel('association', spot, vehicle, '', '0..1', 'parks'),
    rel('association', vehicle, vtype),
    rel('dependency', lot, ticket, '', '', 'creates'),
    rel('implementation', card, payment),
  ];
  d.notes =
    'Requirements:\n- Multiple floors, multiple spot types\n- Issue ticket on entry, pay on exit\n- Pluggable payment strategies\n\nPatterns: Singleton (ParkingLot), Strategy (Payment)';
  return d;
}
