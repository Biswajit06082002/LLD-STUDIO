import { parseMember, formatMemberEdit } from './uml';

describe('parseMember', () => {
  it('parses attributes', () => {
    const m = parseMember('- name: String')!;
    expect(m.isMethod).toBe(false);
    expect(m.visibility).toBe('-');
    expect(m.name).toBe('name');
    expect(m.type).toBe('String');
  });

  it('parses static methods with params', () => {
    const m = parseMember('+ static park(v: Vehicle, floor: int): Ticket')!;
    expect(m.isMethod).toBe(true);
    expect(m.isStatic).toBe(true);
    expect(m.params).toBe('v: Vehicle, floor: int');
    expect(m.type).toBe('Ticket');
  });

  it('round-trips', () => {
    const m = parseMember('# abstract area(): double')!;
    expect(formatMemberEdit(m, true)).toBe('# abstract area(): double');
  });

  it('handles generics', () => {
    const m = parseMember('- spots: Map<String, List<Spot>>')!;
    expect(m.type).toBe('Map<String, List<Spot>>');
  });
});
