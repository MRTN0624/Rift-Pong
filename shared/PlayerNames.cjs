// Alias de presentación, no una identidad ni una credencial.
const MAX_NAME_LENGTH = 16;
const defaultName = slot => 'Jugador ' + slot;

function normalizeName(value) {
    if (typeof value !== 'string' || value.length > MAX_NAME_LENGTH * 3 || !/^[\p{L}\p{M}\p{N} _.-]*$/u.test(value)) return null;
    const name = value.normalize('NFC').trim().replace(/ +/g, ' ');
    if (name.length < 1 || name.length > MAX_NAME_LENGTH ||
        !/^[\p{L}\p{M}\p{N} _.-]+$/u.test(name) || !/[\p{L}\p{N}]/u.test(name)) return null;
    return name;
}

function playerName(room, slot) {
    const name = room?.slots?.find(player => player.slot === slot)?.name;
    return normalizeName(name) || defaultName(slot);
}

module.exports = { MAX_NAME_LENGTH, defaultName, normalizeName, playerName };
