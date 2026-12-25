const express = require('express');
const { RoomError } = require('../services/RoomService.js');

function validateEmptyBody(req, res, next) {
    // De momento no hacen falta nombres de usuario ni otros datos.
    const hasBody = Number(req.get('content-length') || 0) > 0 ||
        req.get('transfer-encoding') !== undefined;

    if (hasBody && !req.is('application/json')) {
        return next(new RoomError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Utiliza application/json.'));
    }

    const body = req.body;
    if (body !== undefined &&
        (body === null || typeof body !== 'object' ||
            Array.isArray(body) || Object.keys(body).length !== 0)) {
        return next(new RoomError(400, 'INVALID_BODY', 'Envía un objeto JSON vacío o ningún cuerpo.'));
    }

    next();
}

function createRoomsRouter(roomService) {
    const router = express.Router();

    router.post('/', validateEmptyBody, (req, res) => {
        const result = roomService.create();
        res.location('/api/rooms/' + result.room.code).status(201).json(result);
    });

    router.get('/:code', (req, res) => {
        res.status(200).json({ room: roomService.get(req.params.code) });
    });

    router.post('/:code/join', validateEmptyBody, (req, res) => {
        res.status(200).json(roomService.join(req.params.code));
    });

    return router;
}

module.exports = { createRoomsRouter };
