package storage

import (
	"context"
	"io"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"
)

type ObjectFetcher interface {
	OpenObject(ctx context.Context, key string) (io.ReadCloser, error)
}

type S3Fetcher struct {
	client *s3.Client
	bucket string
}

func NewS3Fetcher(
	ctx context.Context,
	endpoint string,
	region string,
	bucket string,
	accessKey string,
	secretKey string,
	forcePathStyle bool,
) (*S3Fetcher, error) {
	if region == "" {
		region = "auto"
	}

	cfg, err := config.LoadDefaultConfig(
		ctx,
		config.WithRegion(region),
		config.WithCredentialsProvider(credentials.NewStaticCredentialsProvider(accessKey, secretKey, "")),
	)
	if err != nil {
		return nil, err
	}

	client := s3.NewFromConfig(cfg, func(o *s3.Options) {
		if endpoint != "" {
			o.BaseEndpoint = aws.String(endpoint)
		}
		o.UsePathStyle = forcePathStyle
	})

	return &S3Fetcher{client: client, bucket: bucket}, nil
}

func (f *S3Fetcher) OpenObject(ctx context.Context, key string) (io.ReadCloser, error) {
	out, err := f.client.GetObject(ctx, &s3.GetObjectInput{
		Bucket: aws.String(f.bucket),
		Key:    aws.String(key),
	})
	if err != nil {
		return nil, err
	}
	return out.Body, nil
}
