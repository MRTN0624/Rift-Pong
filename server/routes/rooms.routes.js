const express = require('express');
const { RoomError } = require('../services/RoomService.js');

function validateBody(req, res, next, allowed = []) {
    const hasBody = Number(req.get('content-length') || 0) > 0 ||
        req.get('transfer-encoding') !== undefined;

    if (hasBody && !req.is('application/json')) {
        return next(new RoomError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Utiliza application/json.'));
    }

    const body = req.body;
    if (body !== undefined &&
        (body === null || typeof body !== 'object' ||
            Array.isArray(body) || Object.keys(body).some(key => !allowed.includes(key)))) {
        return next(new RoomError(400, 'INVALID_BODY', 'El cuerpo contiene campos no admitidos.'));
    }

    next();
}

const validateEmptyBody = (req, res, next) => validateBody(req, res, next);
const validateNameBody = (req, res, next) => validateBody(req, res, next, ['name']);

function createRoomsRouter(roomService) {
    const router = express.Router();

    router.post('/', validateNameBody, async (req, res) => {
        const result = await roomService.create(req.body?.name);
        res.location('/api/rooms/' + result.room.code).status(201).json(result);
    });

    router.get('/:code', async (req, res) => {
        res.status(200).json({ room: await roomService.get(req.params.code) });
    });

    router.post('/:code/join', validateNameBody, async (req, res) => {
        res.status(200).json(await roomService.join(req.params.code, req.body?.name));
    });

    router.delete('/:code/session', validateEmptyBody, async (req, res) => {
        // La credencial viaja en Authorization, no en el código público ni la URL.
        const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.get('authorization') || '')?.[1];
        if (!token) throw new RoomError(401, 'INVALID_SESSION', 'La sesión ya no es válida.');
        res.status(200).json(await roomService.leave(req.params.code, token));
    });

    return router;
}

module.exports = { createRoomsRouter };
