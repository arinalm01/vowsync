package db

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type ClipObject struct {
	FileName   string
	ObjectKey  string
	RecordedAt time.Time
}

type ProjectDownloadMeta struct {
	Slug    string
	Expired bool
	Clips   []ClipObject
}

type Repository interface {
	GetProjectClipsForDownload(ctx context.Context, projectID string, scope string) (*ProjectDownloadMeta, error)
}

type PgRepository struct {
	pool *pgxpool.Pool
}

func NewPgRepository(pool *pgxpool.Pool) *PgRepository {
	return &PgRepository{pool: pool}
}

func (r *PgRepository) GetProjectClipsForDownload(
	ctx context.Context,
	projectID string,
	scope string,
) (*ProjectDownloadMeta, error) {
	var slug string
	var status string
	var expiresAt time.Time

	err := r.pool.QueryRow(
		ctx,
		`SELECT slug, status, expires_at FROM projects WHERE id = $1`,
		projectID,
	).Scan(&slug, &status, &expiresAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}

	expired := status == "expired" || !expiresAt.After(time.Now())
	if expired {
		return &ProjectDownloadMeta{Slug: slug, Expired: true}, nil
	}

	query := `
		SELECT file_name, r2_object_key, COALESCE(recorded_at, created_at)
		FROM media_clips
		WHERE project_id = $1
	`
	if scope != "all" {
		query += ` AND clip_type = 'raw'`
	}
	query += ` ORDER BY COALESCE(recorded_at, created_at) ASC`

	rows, err := r.pool.Query(ctx, query, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var clips []ClipObject
	for rows.Next() {
		var c ClipObject
		if err := rows.Scan(&c.FileName, &c.ObjectKey, &c.RecordedAt); err != nil {
			return nil, err
		}
		clips = append(clips, c)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return &ProjectDownloadMeta{
		Slug:    slug,
		Expired: false,
		Clips:   clips,
	}, nil
}
